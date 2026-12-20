import { findActiveKey } from './db.js'

export function authenticate(db) {
  return async function requireActiveKey(request, response, next) {
    const header = request.get('authorization') ?? ''
    const match = /^Bearer +([^ ]+)$/i.exec(header)
    const key = match?.[1]

    if (!key || !/^gw_[a-f0-9]{64}$/.test(key)) {
      return response.status(401).json({ error: 'Invalid gateway key' })
    }

    try {
      request.gatewayKey = await findActiveKey(db, key)
    } catch {
      return response.status(503).json({ error: 'Database unavailable' })
    }

    if (!request.gatewayKey) {
      return response.status(401).json({ error: 'Invalid gateway key' })
    }

    next()
  }
}
