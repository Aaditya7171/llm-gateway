import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from '../app.js'
import { finishRequest, reserveRequest } from '../budget.js'
import {
  openDb, initSchema, createUser, issueKey, revokeKey, findActiveKey, getKeyUsage, getUserUsage
} from '../db.js'

const testUrl = process.env.TEST_DATABASE_URL

function databaseTest(name, run) {
  const skip = testUrl ? false : 'TEST_DATABASE_URL is not set'
  test(name, { skip }, async t => {
    let pool
    let db
    try {
      pool = openDb(testUrl)
      db = await pool.connect()
    } catch {
      await pool?.end()
      throw new Error('Could not connect using TEST_DATABASE_URL')
    }
    t.after(async () => {
      try {
        await db.query('ROLLBACK')
      } finally {
        db.release()
        await pool.end()
      }
    })
    await db.query('BEGIN')
    await initSchema(db)
    await run(db)
  })
}

function addOwner(db) {
  return createUser(db, "O'Brien", `${randomUUID()}@example.com`)
}

async function addUsage(db, keyId, amount) {
  await db.query('UPDATE gateway_keys SET used_requests = used_requests + 1 WHERE id = $1', [keyId])
  await db.query(
    `INSERT INTO gateway_usage (key_id, model, estimated_usd, status)
     VALUES ($1, 'fixture', $2, 'success')`,
    [keyId, amount]
  )
}

databaseTest('one email identifies one owner', async db => {
  const email = `${randomUUID()}@example.com`
  await createUser(db, 'First', email)
  await assert.rejects(createUser(db, 'Second', email), { code: '23505' })
})

databaseTest('a key must reference an existing owner', async db => {
  await assert.rejects(issueKey(db, -1, 'Demo', 10), { code: '23503' })
})

databaseTest('only the SHA-256 digest is stored and it must be unique', async db => {
  const userId = await addOwner(db)
  const { id, key } = await issueKey(db, userId, 'Demo', 1)
  const result = await db.query('SELECT * FROM gateway_keys WHERE id = $1', [id])
  const row = result.rows[0]
  assert.ok(/^gw_[0-9a-f]{64}$/.test(key))
  assert.ok(row.key_hash === createHash('sha256').update(key).digest('hex'))
  assert.ok(!JSON.stringify(row).includes(key))
  await assert.rejects(db.query(
    `INSERT INTO gateway_keys (user_id, name, key_hash, request_limit)
     VALUES ($1, 'Copy', $2, 1)`, [userId, row.key_hash]
  ), { code: '23505' })
})

databaseTest('one owner can have independent key limits and counters', async db => {
  const userId = await addOwner(db)
  const first = await issueKey(db, userId, 'First', 1)
  const second = await issueKey(db, userId, 'Second', 5)
  await db.query('UPDATE gateway_keys SET used_requests = 1 WHERE id = $1', [first.id])
  const firstUsage = await getKeyUsage(db, first.id)
  const secondUsage = await getKeyUsage(db, second.id)
  assert.equal(firstUsage.request_limit, 1)
  assert.equal(firstUsage.used_requests, 1)
  assert.equal(secondUsage.request_limit, 5)
  assert.equal(secondUsage.used_requests, 0)
  assert.equal((await findActiveKey(db, first.key)).id, first.id)
  await assert.rejects(db.query(
    'UPDATE gateway_keys SET used_requests = 2 WHERE id = $1', [first.id]
  ), { code: '23514' })
})

databaseTest('revocation preserves spend without disabling sibling keys or mixing owners', async db => {
  const owner = await addOwner(db)
  const otherOwner = await addOwner(db)
  const first = await issueKey(db, owner, 'Demo', 3)
  const second = await issueKey(db, owner, 'Local', 5)
  const other = await issueKey(db, otherOwner, 'Demo', 3)
  assert.equal((await getUserUsage(db, owner)).attempts, '0')
  await addUsage(db, first.id, '0.00012000')
  await addUsage(db, second.id, '0.00008000')
  await addUsage(db, second.id, null)
  await addUsage(db, other.id, '0.00030000')
  assert.equal(await revokeKey(db, second.id), true)
  assert.equal(await revokeKey(db, second.id), false)
  assert.equal(await findActiveKey(db, second.key), undefined)
  assert.equal(await getKeyUsage(db, second.id), undefined)
  assert.deepEqual(await findActiveKey(db, first.key), { id: first.id, user_id: owner })
  assert.deepEqual(await getUserUsage(db, owner), {
    id: owner, attempts: '3', known_usd: '0.00020000', unpriced: '1'
  })
  assert.equal((await getUserUsage(db, otherOwner)).known_usd, '0.00030000')
})

async function withUsage(db, run) {
  const server = createApp({ db }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await run(`http://127.0.0.1:${server.address().port}/usage`)
  } finally {
    server.close()
    await once(server, 'close')
  }
}

databaseTest('HTTP authentication rejects missing, malformed, unknown and revoked keys', async db => {
  const revoked = await issueKey(db, await addOwner(db), 'Revoked', 2)
  await revokeKey(db, revoked.id)
  await withUsage(db, async url => {
    const headers = [
      {},
      { authorization: 'Bearer invalid' },
      { authorization: 'Bearer gw_' + 'a'.repeat(64) },
      { authorization: 'Bearer ' + revoked.key }
    ]
    for (const header of headers) {
      const response = await fetch(url, { headers: header })
      assert.equal(response.status, 401)
      assert.deepEqual(await response.json(), { error: 'Invalid gateway key' })
    }
  })
})

databaseTest('a caller cannot select another key or owner through HTTP parameters', async db => {
  const owner = await addOwner(db)
  const otherOwner = await addOwner(db)
  const first = await issueKey(db, owner, 'First', 2)
  const sibling = await issueKey(db, owner, 'Sibling', 2)
  const other = await issueKey(db, otherOwner, 'Other', 2)
  await addUsage(db, first.id, '0.00012000')
  await addUsage(db, sibling.id, '0.00008000')
  await addUsage(db, other.id, '0.00030000')
  await withUsage(db, async url => {
    for (const target of [sibling, other]) {
      const response = await fetch(`${url}?key_id=${target.id}&user_id=${otherOwner}`, {
        headers: { authorization: 'Bearer ' + first.key }
      })
      assert.equal(response.status, 200)
      const body = await response.text()
      assert.ok(!body.includes(first.key))
      assert.deepEqual(JSON.parse(body), {
        limit: 2, used: 1, remaining: 1, successful: 1, failed: 0, pending: 0,
        unpriced: 0, inputTokens: null, outputTokens: null, estimatedUsd: '0.00012000'
      })
    }
  })
})

test('a failed key lookup returns 503 without revealing database details', async () => {
  const unavailable = {
    async query() {
      throw new Error('private database details')
    }
  }
  await withUsage(unavailable, async url => {
    const response = await fetch(url, {
      headers: { authorization: 'Bearer gw_' + 'b'.repeat(64) }
    })
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'Database unavailable' })
  })
})

databaseTest('unused keys report zero usage without a Gemini configuration', async db => {
  const key = await issueKey(db, await addOwner(db), 'New', 3)
  await withUsage(db, async url => {
    const response = await fetch(url, { headers: { authorization: 'Bearer ' + key.key } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), {
      limit: 3, used: 0, remaining: 3, successful: 0, failed: 0, pending: 0,
      unpriced: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: '0.00000000'
    })
  })
  assert.equal((await getKeyUsage(db, key.id)).attempts, '0')
})

databaseTest('mixed outcomes report known totals and count timeouts as failures', async db => {
  const key = await issueKey(db, await addOwner(db), 'Mixed', 6)
  const outcomes = [
    ['success', { inputTokens: 100, outputTokens: 60, estimatedUsd: '0.00018000' }],
    ['failed', { inputTokens: 100, outputTokens: 10, estimatedUsd: '0.00005500' }],
    ['timeout', null],
    ['success', { inputTokens: 5, outputTokens: null, estimatedUsd: null }]
  ]
  for (const [status, usage] of outcomes) {
    const { requestId } = await reserveRequest(db, key.id, 'fixture')
    await finishRequest(db, requestId, status, usage)
  }
  await reserveRequest(db, key.id, 'fixture')
  await withUsage(db, async url => {
    const response = await fetch(url, { headers: { authorization: 'Bearer ' + key.key } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      limit: 6, used: 5, remaining: 1, successful: 2, failed: 2, pending: 1,
      unpriced: 3, inputTokens: 205, outputTokens: 70, estimatedUsd: '0.00023500'
    })
  })
})

databaseTest('unknown usage stays null while reported zero tokens stay zero', async db => {
  const key = await issueKey(db, await addOwner(db), 'Partial', 1)
  const { requestId } = await reserveRequest(db, key.id, 'fixture')
  await finishRequest(db, requestId, 'failed', { inputTokens: 0 })
  await withUsage(db, async url => {
    const response = await fetch(url, { headers: { authorization: 'Bearer ' + key.key } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      limit: 1, used: 1, remaining: 0, successful: 0, failed: 1, pending: 0,
      unpriced: 1, inputTokens: 0, outputTokens: null, estimatedUsd: null
    })
  })
})

test('usage rechecks active status and hides errors after authentication', async () => {
  for (const status of [401, 503]) {
    let queries = 0
    const db = {
      async query() {
        queries++
        if (queries === 1) return { rows: [{ id: 1, user_id: 1 }] }
        if (status === 401) return { rows: [] }
        throw new Error('private database details')
      }
    }
    await withUsage(db, async url => {
      const response = await fetch(url, {
        headers: { authorization: 'Bearer gw_' + 'c'.repeat(64) }
      })
      assert.equal(queries, 2)
      assert.equal(response.status, status)
      const error = status === 401 ? 'Invalid gateway key' : 'Database unavailable'
      assert.deepEqual(await response.json(), { error })
    })
  }
})
