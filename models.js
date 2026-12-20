function readLimit(name, maximum) {
  const value = process.env[name]
  if (!value) return maximum
  if (!/^[1-9]\d*$/.test(value) || Number(value) > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}`)
  }
  return Number(value)
}

const defaultModel = Object.freeze({
  id: 'gemini-3.5-flash-lite',
  inputPricePerMillion: 0.30,
  outputPricePerMillion: 2.50,
  timeoutMs: readLimit('GEMINI_TIMEOUT_MS', 30000),
  maxOutputTokens: readLimit('GEMINI_MAX_OUTPUT_TOKENS', 1024)
})

export const maxMessageLength = 4000

export function selectModel() {
  return defaultModel
}
