import { setTimeout as sleep } from 'node:timers/promises'
import { finishRequest, reserveRequest } from './budget.js'

const retryDelays = [1000, 3000, 5000]
const temporaryStatuses = [429, 500, 502, 503, 504]

export async function callProvider(generate, message, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await generate(message)
      if (typeof result?.text !== 'string' || !result.text.trim()) {
        return { status: 'failed', httpStatus: 502, usage: result?.usage }
      }
      return { status: 'success', text: result.text, usage: result.usage }
    } catch (error) {
      if (error?.name === 'TimeoutError') {
        return { status: 'timeout', httpStatus: 504 }
      }
      if (!temporaryStatuses.includes(error?.status)) {
        return { status: 'failed', httpStatus: 502, usage: error?.usage }
      }
      if (attempt === retryDelays.length) {
        return { status: 'failed', httpStatus: 503, usage: error.usage }
      }
      await wait(retryDelays[attempt])
    }
  }
}

export function createChatHandler({ db, model, generate, wait }) {
  return async function handleChat(request, response) {
    const body = request.body
    const message = typeof body?.message === 'string' ? body.message.trim() : ''
    if (!message || message.length > 4000 || Object.keys(body).length !== 1) {
      return response.status(400).json({ error: 'Invalid message' })
    }

    try {
      const reservation = await reserveRequest(db, request.gatewayKey.id, model)
      if (reservation.error === 'inactive') {
        return response.status(401).json({ error: 'Invalid gateway key' })
      }
      if (reservation.error === 'exhausted') {
        return response.status(429).json({ error: 'Request limit reached' })
      }

      const { requestId } = reservation
      const result = await callProvider(generate, message, wait)
      const saved = await finishRequest(db, requestId, result.status, result.usage)
      if (!saved) {
        return response.status(503).json({ error: 'Could not finalize request' })
      }

      if (result.status !== 'success') {
        return response.status(result.httpStatus).json({ error: 'Provider request failed' })
      }
      response.json({ requestId, model, text: result.text, usage: result.usage ?? null })
    } catch {
      response.status(503).json({ error: 'Database unavailable' })
    }
  }
}
