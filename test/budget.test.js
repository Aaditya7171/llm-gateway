import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from '../app.js'
import { finishRequest, reserveRequest } from '../budget.js'
import { createGeminiProvider } from '../gemini.js'
import { maxMessageLength, selectModel } from '../models.js'
import { createUser, getKeyUsage, initSchema, issueKey, openDb, revokeKey } from '../db.js'

function budgetTest(name, run) {
  const url = process.env.TEST_DATABASE_URL
  test(name, { skip: url ? false : 'TEST_DATABASE_URL is not set' }, async t => {
    let db
    let userId
    let key
    try {
      db = openDb(url)
      await initSchema(db)
    } catch {
      await db?.end()
      throw new Error('Could not initialize the budget test database using TEST_DATABASE_URL')
    }

    t.after(async () => {
      try {
        if (key) {
          await db.query('DELETE FROM gateway_usage WHERE key_id = $1', [key.id])
          await db.query('DELETE FROM gateway_keys WHERE id = $1', [key.id])
        }
        if (userId) await db.query('DELETE FROM users WHERE id = $1', [userId])
      } finally {
        await db.end()
      }
    })
    userId = await createUser(db, 'Budget test', `${randomUUID()}@example.com`)
    key = await issueKey(db, userId, 'Last slot', 1)
    await run(db, key)
  })
}

budgetTest('a failed pending insert rolls back its counter increment', async (db, key) => {
  await assert.rejects(reserveRequest(db, key.id, ''), { code: '23514' })
  const usage = await getKeyUsage(db, key.id)
  assert.equal(usage.used_requests, 0)
  assert.equal(usage.attempts, '0')
})

budgetTest('an empty reservation distinguishes a full key from revoked and missing keys', async (db, key) => {
  const { requestId } = await reserveRequest(db, key.id, 'fixture')
  assert.ok(requestId)
  assert.deepEqual(await reserveRequest(db, key.id, 'fixture'), { error: 'exhausted' })
  await revokeKey(db, key.id)
  assert.deepEqual(await reserveRequest(db, key.id, 'fixture'), { error: 'inactive' })
  assert.deepEqual(await reserveRequest(db, -1, 'fixture'), { error: 'inactive' })
  assert.equal(await finishRequest(db, requestId, 'failed'), true)
  const result = await db.query('SELECT active, used_requests FROM gateway_keys WHERE id = $1', [key.id])
  assert.deepEqual(result.rows[0], { active: false, used_requests: 1 })
})

budgetTest('duplicate failure reports leave one counted attempt and one final outcome', async (db, key) => {
  const { requestId } = await reserveRequest(db, key.id, 'fixture')
  const results = await Promise.all([
    finishRequest(db, requestId, 'failed'),
    finishRequest(db, requestId, 'failed')
  ])
  assert.deepEqual(results.sort(), [false, true])
  assert.equal(await finishRequest(db, requestId, 'success'), false)
  assert.deepEqual(await reserveRequest(db, key.id, 'fixture'), { error: 'exhausted' })
  const usage = await getKeyUsage(db, key.id)
  assert.equal(usage.used_requests, 1)
  assert.equal(usage.attempts, '1')
  assert.deepEqual(await usageRows(db, key.id), [{ id: requestId, status: 'failed', estimated_usd: null }])
})

budgetTest('two database connections racing for one slot create one pending row', async (db, key) => {
  const first = await db.connect()
  let second
  try {
    second = await db.connect()
    const results = await Promise.all([
      reserveRequest(first, key.id, 'fixture'),
      reserveRequest(second, key.id, 'fixture')
    ])
    assert.equal(results.filter(result => result.requestId).length, 1)
    assert.equal(results.filter(result => result.error === 'exhausted').length, 1)
    const pending = await db.query('SELECT status FROM gateway_usage WHERE key_id = $1', [key.id])
    assert.deepEqual(pending.rows, [{ status: 'pending' }])
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
  } finally {
    first.release()
    second?.release()
  }
})

async function withChat(db, key, generate, run) {
  const app = createApp({ db, generate })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const authorization = 'Bearer ' + key.key

  async function send(body = { message: 'fixture' }) {
    const response = await fetch(baseUrl + '/chat', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
    return { status: response.status, body: await response.json() }
  }

  async function readUsage() {
    const response = await fetch(baseUrl + '/usage', { headers: { authorization } })
    assert.equal(response.status, 200)
    return response.json()
  }

  try {
    await run(send, readUsage)
  } finally {
    server.close()
    await once(server, 'close')
  }
}

async function usageRows(db, keyId) {
  const result = await db.query(
    'SELECT id, status, estimated_usd FROM gateway_usage WHERE key_id = $1 ORDER BY id',
    [keyId]
  )
  return result.rows
}

budgetTest('two simultaneous HTTP requests for one final slot make only one provider call', async (db, key) => {
  let calls = 0
  async function generate() {
    calls++
    return { text: 'ok', usage: { inputTokens: 2, outputTokens: 1, estimatedUsd: '0.00001000' } }
  }
  await withChat(db, key, generate, async send => {
    const replies = await Promise.all([send(), send()])
    assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 429])
    assert.equal(calls, 1)
    const success = replies.find(reply => reply.status === 200)
    assert.deepEqual(await usageRows(db, key.id), [
      { id: success.body.requestId, status: 'success', estimated_usd: '0.00001000' }
    ])
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
  })
})

budgetTest('bad input and revoked credentials never reserve or call the provider', async (db, key) => {
  let calls = 0
  await withChat(db, key, async () => { calls++ }, async send => {
    for (const body of ['{', {}, [], { message: ' ' }, { message: 1 },
      { message: 'x'.repeat(maxMessageLength + 1) }, { message: 'fixture', model: 'override' },
      { message: 'fixture', maxOutputTokens: 1 }, { message: 'fixture', price: 0 }]) {
      assert.equal((await send(body)).status, 400)
    }
    assert.equal((await send({ message: 'x'.repeat(33000) })).status, 413)
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 0)
    await revokeKey(db, key.id)
    assert.equal((await send()).status, 401)
    assert.equal(calls, 0)
    assert.deepEqual(await usageRows(db, key.id), [])
  })
})

budgetTest('the input boundary uses one selected model in the call, reply and stored record', async (db, key) => {
  let selected
  let length
  async function generate(message, model) {
    selected = model
    length = message.length
    return { text: 'ok' }
  }
  await withChat(db, key, generate, async send => {
    const reply = await send({ message: ' ' + 'x'.repeat(maxMessageLength) + ' ' })
    assert.equal(reply.status, 200)
    assert.equal(length, maxMessageLength)
    assert.equal(selected, selectModel())
    assert.equal(reply.body.model, selected.id)
    assert.equal(reply.body.truncated, false)
    assert.equal(reply.body.usage, null)
    const result = await db.query('SELECT model FROM gateway_usage WHERE id = $1', [reply.body.requestId])
    assert.equal(result.rows[0].model, selected.id)
  })
})

budgetTest('a partial Gemini reply records thinking tokens and consumes a single slot', async (db, key) => {
  let calls = 0
  const generate = createGeminiProvider('fixture', async () => {
    calls++
    return Response.json({
      candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'Partial answer' }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 10 }
    })
  })
  await withChat(db, key, generate, async (send, readUsage) => {
    const reply = await send()
    assert.equal(reply.status, 200)
    const { requestId } = reply.body
    assert.deepEqual(reply.body, {
      requestId, model: selectModel().id, text: 'Partial answer', truncated: true,
      usage: { inputTokens: 100, outputTokens: 60, estimatedUsd: '0.00018000' }
    })
    const result = await db.query(
      'SELECT id, model, status, input_tokens, output_tokens, estimated_usd FROM gateway_usage WHERE key_id = $1',
      [key.id]
    )
    assert.deepEqual(result.rows, [{
      id: requestId, model: selectModel().id, status: 'success',
      input_tokens: 100, output_tokens: 60, estimated_usd: '0.00018000'
    }])
    assert.equal((await send()).status, 429)
    const summary = await readUsage()
    assert.deepEqual(summary, {
      limit: 1, used: 1, remaining: 0, successful: 1, failed: 0, pending: 0,
      unpriced: 0, ...reply.body.usage
    })
    assert.deepEqual(await readUsage(), summary)
    assert.equal(calls, 1)
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
  })
})

budgetTest('an unusable response costs one slot and preserves known usage', async (db, key) => {
  let calls = 0
  const generate = createGeminiProvider('fixture', async () => {
    calls++
    return Response.json({
      candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ thought: true, text: 'hidden' }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 0, thoughtsTokenCount: 10 }
    })
  })
  await withChat(db, key, generate, async send => {
    assert.equal((await send()).status, 502)
    assert.equal((await send()).status, 429)
    assert.equal(calls, 1)
    const usage = await getKeyUsage(db, key.id)
    assert.equal(usage.used_requests, 1)
    assert.equal(usage.attempts, '1')
    assert.equal(usage.known_usd, '0.00005500')
  })
})

budgetTest('a pending provider call holds the last slot while another request is rejected', async (db, key) => {
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  let calls = 0
  async function generate() {
    calls++
    if (calls === 1) {
      started.resolve()
      await resume.promise
    }
    return { text: 'ok', usage: null }
  }
  await withChat(db, key, generate, async (send, readUsage) => {
    const first = send()
    try {
      await Promise.race([started.promise, first])
      assert.equal(calls, 1)
      const rows = await usageRows(db, key.id)
      assert.equal(rows[0].status, 'pending')
      assert.deepEqual(await readUsage(), {
        limit: 1, used: 1, remaining: 0, successful: 0, failed: 0, pending: 1,
        unpriced: 1, inputTokens: null, outputTokens: null, estimatedUsd: null
      })
      assert.equal((await send()).status, 429)
      assert.equal(calls, 1)
    } finally {
      resume.resolve()
    }
    assert.equal((await first).status, 200)
    const summary = await readUsage()
    assert.equal(summary.pending, 0)
    assert.equal(summary.successful, 1)
    assert.equal(summary.used, 1)
    assert.equal(calls, 1)
  })
})

budgetTest('upstream throttling consumes the last slot without retrying', async (db, key) => {
  let calls = 0
  async function generate() {
    calls++
    throw Object.assign(new Error(), { status: 429 })
  }
  await withChat(db, key, generate, async send => {
    assert.equal((await send()).status, 503)
    assert.equal((await send()).status, 429)
    assert.equal(calls, 1)
    const rows = await usageRows(db, key.id)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].status, 'failed')
    assert.equal(rows[0].estimated_usd, null)
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
  })
})

budgetTest('a timeout consumes the last slot without a second provider call', async (db, key) => {
  let calls = 0
  async function generate() {
    calls++
    throw new DOMException('fixture', 'TimeoutError')
  }
  await withChat(db, key, generate, async send => {
    assert.equal((await send()).status, 504)
    assert.equal((await send()).status, 429)
    assert.equal(calls, 1)
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
    const rows = await usageRows(db, key.id)
    assert.equal(rows[0].status, 'timeout')
    assert.equal(rows[0].estimated_usd, null)
  })
})

budgetTest('a rejected final write leaves a pending row and never repeats the provider call', async (db, key) => {
  let calls = 0
  async function generate() {
    calls++
    return { text: 'ok', usage: { inputTokens: -1 } }
  }
  await withChat(db, key, generate, async send => {
    assert.equal((await send()).status, 503)
    assert.equal(calls, 1)
    assert.equal((await getKeyUsage(db, key.id)).used_requests, 1)
    const rows = await usageRows(db, key.id)
    assert.equal(rows[0].status, 'pending')
  })
})
