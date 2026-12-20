function validCount(value) {
  return Number.isInteger(value) && value >= 0 && value <= 2147483647
}

export function calculateCost(model, inputTokens, outputTokens) {
  if (!validCount(inputTokens) || !validCount(outputTokens)) return null
  const inputCost = inputTokens * model.inputPricePerMillion
  const outputCost = outputTokens * model.outputPricePerMillion
  return ((inputCost + outputCost) / 1_000_000).toFixed(8)
}

export function readUsage(model, metadata) {
  if (!metadata) return null
  const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount = 0 } = metadata
  const inputTokens = validCount(promptTokenCount) ? promptTokenCount : null
  let outputTokens = null
  if (validCount(candidatesTokenCount) && validCount(thoughtsTokenCount)) {
    const totalOutput = candidatesTokenCount + thoughtsTokenCount
    if (validCount(totalOutput)) outputTokens = totalOutput
  }
  return { inputTokens, outputTokens, estimatedUsd: calculateCost(model, inputTokens, outputTokens) }
}
