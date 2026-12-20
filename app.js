import express from 'express'
import { authenticate } from './auth.js'
import { createChatHandler } from './chat.js'

function getHealth(request, response) {
  response.json({ status: 'ok' })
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
