import assert from 'node:assert/strict'
import test from 'node:test'
import { callProvider } from '../chat.js'

test('temporary HTTP failures return 503 without retries', async () => {
  for (const status of [429, 500, 502, 503, 504]) {
    let calls = 0
    async function generate() {
      calls++
      throw Object.assign(new Error(), { status })
    }
    const result = await callProvider(generate, 'fixture')
    assert.equal(result.httpStatus, 503)
    assert.equal(calls, 1)
  }
})

test('network errors, local timeouts and permanent rejections stop immediately', async () => {
  for (const error of [new TypeError(), new DOMException('', 'TimeoutError'),
    Object.assign(new Error(), { status: 400 }), Object.assign(new Error(), { status: 501 })]) {
    let calls = 0
    async function generate() {
      calls++
      throw error
    }
    const result = await callProvider(generate, 'fixture')
    assert.equal(result.httpStatus, error.name === 'TimeoutError' ? 504 : 502)
    assert.equal(calls, 1)
  }
})

test('an unusable response preserves known usage without another call', async () => {
  const usage = { inputTokens: 10, outputTokens: 0, estimatedUsd: '0.00001000' }
  let calls = 0
  async function generate() {
    calls++
    return { text: ' ', usage }
  }
  const result = await callProvider(generate, 'fixture')
  assert.equal(calls, 1)
  assert.deepEqual(result, { status: 'failed', httpStatus: 502, usage })
})
