import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateCost, readUsage } from '../cost.js'
import { selectModel } from '../models.js'

const model = selectModel()

test('reported thinking tokens count once even when a total is present', () => {
  const counts = { promptTokenCount: 100, candidatesTokenCount: 50 }
  assert.equal(readUsage(model, counts).estimatedUsd, '0.00015500')
  const usage = readUsage(model, { ...counts, thoughtsTokenCount: 10, totalTokenCount: 160 })
  assert.deepEqual(usage, { inputTokens: 100, outputTokens: 60, estimatedUsd: '0.00018000' })
})

test('cost uses the supplied model rates and preserves reported zero counts', () => {
  const rates = { inputPricePerMillion: 1, outputPricePerMillion: 2 }
  assert.equal(calculateCost(rates, 100, 50), '0.00020000')
  assert.equal(calculateCost(model, 0, 0), '0.00000000')
})

test('missing or invalid measurements never invent a price', () => {
  assert.equal(readUsage(model, undefined), null)
  assert.deepEqual(readUsage(model, { promptTokenCount: 3 }), {
    inputTokens: 3, outputTokens: null, estimatedUsd: null
  })
  for (const value of [-1, 0.1, '3', null, 2147483648]) {
    const usage = readUsage(model, { promptTokenCount: 1, candidatesTokenCount: 2, thoughtsTokenCount: value })
    assert.equal(usage.outputTokens, null)
    assert.equal(usage.estimatedUsd, null)
    assert.equal(calculateCost(model, value, 2), null)
  }
})
