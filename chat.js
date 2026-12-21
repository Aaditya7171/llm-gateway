import { finishRequest, reserveRequest } from './budget.js'
import { maxMessageLength, selectModel } from './models.js'
import { routeMessage } from './router.js'

const temporaryStatuses = [429, 500, 502, 503, 504]

export async function callProvider(generate, message, model) {
  try {
    const result = await generate(message, model)
    if (typeof result?.text !== 'string' || !result.text.trim()) {
      return { status: 'failed', httpStatus: 502, usage: result?.usage }
    }
    return { status: 'success', text: result.text, truncated: result.truncated === true, usage: result.usage }
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      return { status: 'timeout', httpStatus: 504 }
    }
    const httpStatus = temporaryStatuses.includes(error?.status) ? 503 : 502
    return { status: 'failed', httpStatus, usage: error?.usage }
  }
}

export function createChatHandler({ db, generate }) {
  return async function handleChat(request, response) {
    const body = request.body
    const message = typeof body?.message === 'string' ? body.message.trim() : ''
    if (!message || message.length > maxMessageLength || Object.keys(body).length !== 1) {
      return response.status(400).json({ error: 'Invalid message' })
    }

    const routing = routeMessage(message)
    const model = selectModel(routing.tier)
    try {
      const reservation = await reserveRequest(db, request.gatewayKey.id, model.id)
      if (reservation.error === 'inactive') {
        return response.status(401).json({ error: 'Invalid gateway key' })
      }
      if (reservation.error === 'exhausted') {
        return response.status(429).json({ error: 'Request limit reached' })
      }

      const { requestId } = reservation
      const result = await callProvider(generate, message, model)
      const saved = await finishRequest(db, requestId, result.status, result.usage)
      if (!saved) {
        return response.status(503).json({ error: 'Could not finalize request' })
      }

      if (result.status !== 'success') {
        return response.status(result.httpStatus).json({ error: 'Provider request failed' })
      }
      response.json({
        requestId,
        model: model.id,
        routing,
        text: result.text,
        truncated: result.truncated,
        usage: result.usage ?? null
      })
    } catch {
      response.status(503).json({ error: 'Database unavailable' })
    }
  }
}
