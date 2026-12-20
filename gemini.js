import { readUsage } from './cost.js'

export function createGeminiProvider(apiKey, send = fetch) {
  return async function generateContent(message, model) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`
    const response = await send(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(model.timeoutMs),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: message }] }],
        generationConfig: { maxOutputTokens: model.maxOutputTokens }
      })
    })

    if (!response.ok) {
      await response.body?.cancel()
      throw Object.assign(new Error('Gemini request failed'), { status: response.status })
    }

    const payload = await response.json()
    const usage = readUsage(model, payload?.usageMetadata)
    const candidate = Array.isArray(payload?.candidates) ? payload.candidates[0] : undefined
    const parts = candidate?.content?.parts
    const blocked = Array.isArray(candidate?.safetyRatings) && candidate.safetyRatings.some(rating => rating?.blocked)
    if (payload?.promptFeedback?.blockReason || blocked || !Array.isArray(parts) ||
        !['STOP', 'MAX_TOKENS'].includes(candidate.finishReason)) {
      return { text: '', usage }
    }
    const text = parts
      .filter(part => !part?.thought && typeof part?.text === 'string')
      .map(part => part.text)
      .join('')
    return { text, usage, truncated: candidate.finishReason === 'MAX_TOKENS' }
  }
}
