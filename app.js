import express from 'express'
import { authenticate } from './auth.js'
import { createChatHandler } from './chat.js'
import { getKeyUsage } from './db.js'

function getHealth(request, response) {
  response.json({ status: 'ok' })
}

function usageSummary(row) {
  const unused = row.attempts === '0'
  function tokenTotal(value) {
    if (unused) return 0
    return value === null ? null : Number(value)
  }

  return {
    limit: row.request_limit,
    used: row.used_requests,
    remaining: row.request_limit - row.used_requests,
    successful: Number(row.successful),
    failed: Number(row.failed),
    pending: Number(row.pending),
    unpriced: Number(row.unpriced),
    inputTokens: tokenTotal(row.input_tokens),
    outputTokens: tokenTotal(row.output_tokens),
    estimatedUsd: unused ? '0.00000000' : row.known_usd
  }
}

function handleRequestError(error, request, response, next) {
  if (response.headersSent) return next(error)
  if (error.status === 413) return response.status(413).json({ error: 'Request body too large' })
  if (error.status === 415) return response.status(415).json({ error: 'Unsupported encoding' })
  if (error.status === 400) return response.status(400).json({ error: 'Invalid JSON' })
  response.status(500).json({ error: 'Internal server error' })
}

export function createApp({ db, generate } = {}) {
  const app = express()
  app.get('/health', getHealth)

  if (db) {
    app.get('/usage', authenticate(db), async function getUsage(request, response) {
      let usage
      try {
        usage = await getKeyUsage(db, request.gatewayKey.id)
      } catch {
        return response.status(503).json({ error: 'Database unavailable' })
      }
      if (!usage) return response.status(401).json({ error: 'Invalid gateway key' })
      response.set('Cache-Control', 'no-store').json(usageSummary(usage))
    })
  } else {
    app.get('/usage', (request, response) => {
      response.status(503).json({ error: 'Database unavailable' })
    })
  }

  if (db && generate) {
    app.post('/chat', authenticate(db), express.json({ limit: '32kb' }), createChatHandler({ db, generate }))
  } else {
    app.post('/chat', (request, response) => {
      response.status(503).json({ error: 'Chat unavailable' })
    })
  }

  app.use(handleRequestError)
  return app
}
