function readLimit(name, maximum) {
  const value = process.env[name]
  if (!value) return maximum
  if (!/^[1-9]\d*$/.test(value) || Number(value) > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}`)
  }
  return Number(value)
}

const limits = {
  timeoutMs: readLimit('GEMINI_TIMEOUT_MS', 60000),
  maxOutputTokens: readLimit('GEMINI_MAX_OUTPUT_TOKENS', 2048)
}

const flashLite = Object.freeze({
  ...limits,
  id: 'gemini-3.5-flash-lite',
  inputPricePerMillion: 0.30,
  outputPricePerMillion: 2.50
})

const flash = Object.freeze({
  ...limits,
  id: 'gemini-3.8-flash',
  inputPricePerMillion: 0.75,
  outputPricePerMillion: 3.75
})

const flashFrom2027 = Object.freeze({
  ...flash,
  inputPricePerMillion: 1.50,
  outputPricePerMillion: 7.50
})

export const maxMessageLength = 4000

export function selectModel(tier = 'economy', now = Date.now()) {
  if (tier === 'capable') return now < Date.UTC(2027, 0, 1) ? flash : flashFrom2027
  return flashLite
}
