export async function reserveRequest(db, keyId, model) {
  const result = await db.query(
    `WITH reserved AS (
       UPDATE gateway_keys
       SET used_requests = used_requests + 1
       WHERE id = $1 AND active AND used_requests < request_limit
       RETURNING id
     )
     INSERT INTO gateway_usage (key_id, model)
     SELECT id, $2 FROM reserved
     RETURNING id`,
    [keyId, model]
  )

  if (result.rowCount === 1) {
    return { requestId: result.rows[0].id }
  }

  const key = await db.query('SELECT id FROM gateway_keys WHERE id = $1 AND active', [keyId])
  return { error: key.rowCount === 1 ? 'exhausted' : 'inactive' }
}

export async function finishRequest(db, requestId, status, usage) {
  if (!['success', 'failed', 'timeout'].includes(status)) {
    throw new Error('Invalid final request status')
  }

  const result = await db.query(
    `UPDATE gateway_usage
     SET status = $2, input_tokens = $3, output_tokens = $4, estimated_usd = $5
     WHERE id = $1 AND status = 'pending'`,
    [requestId, status, usage?.inputTokens, usage?.outputTokens, usage?.estimatedUsd]
  )
  return result.rowCount === 1
}
