import { readFile } from 'node:fs/promises'
import { createHash, randomBytes } from 'node:crypto'
import { Pool } from 'pg'

export function openDb(connectionString) {
  if (!connectionString || !/^postgres(ql)?:\/\//.test(connectionString)) {
    throw new Error('A PostgreSQL connection URL is required.')
  }

  return new Pool({ connectionString, connectionTimeoutMillis: 5000 })
}

export async function initSchema(db) {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await db.query(sql)
}

export async function createUser(db, name, email) {
  const result = await db.query(
    'INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id',
    [name, email]
  )
  return result.rows[0].id
}

function hashKey(key) {
  return createHash('sha256').update(key).digest('hex')
}

export async function issueKey(db, userId, name, requestLimit) {
  const key = 'gw_' + randomBytes(32).toString('hex')
  const result = await db.query(
    `INSERT INTO gateway_keys (user_id, name, key_hash, request_limit)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [userId, name, hashKey(key), requestLimit]
  )
  return { id: result.rows[0].id, key }
}

export async function findActiveKey(db, key) {
  const result = await db.query(
    'SELECT id, user_id FROM gateway_keys WHERE key_hash = $1 AND active',
    [hashKey(key)]
  )
  return result.rows[0]
}

export async function revokeKey(db, keyId) {
  const result = await db.query(
    'UPDATE gateway_keys SET active = false WHERE id = $1 AND active',
    [keyId]
  )
  return result.rowCount === 1
}

export async function getKeyUsage(db, keyId) {
  const result = await db.query(
    `SELECT k.id, k.request_limit, k.used_requests,
            COUNT(g.id) AS attempts,
            COUNT(*) FILTER (WHERE g.status = 'success') AS successful,
            COUNT(*) FILTER (WHERE g.status IN ('failed', 'timeout')) AS failed,
            COUNT(*) FILTER (WHERE g.status = 'pending') AS pending,
            SUM(g.input_tokens) AS input_tokens,
            SUM(g.output_tokens) AS output_tokens,
            SUM(g.estimated_usd) AS known_usd,
            COUNT(g.id) - COUNT(g.estimated_usd) AS unpriced
     FROM gateway_keys AS k
     LEFT JOIN gateway_usage AS g ON g.key_id = k.id
     WHERE k.id = $1 AND k.active
     GROUP BY k.id`,
    [keyId]
  )
  return result.rows[0]
}

export async function getUserUsage(db, userId) {
  const result = await db.query(
    `SELECT u.id,
            COUNT(g.id) AS attempts,
            SUM(g.estimated_usd) AS known_usd,
            COUNT(g.id) - COUNT(g.estimated_usd) AS unpriced
     FROM users AS u
     LEFT JOIN gateway_keys AS k ON k.user_id = u.id
     LEFT JOIN gateway_usage AS g ON g.key_id = k.id
     WHERE u.id = $1
     GROUP BY u.id`,
    [userId]
  )
  return result.rows[0]
}
