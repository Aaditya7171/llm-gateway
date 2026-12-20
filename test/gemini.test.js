import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { callProvider } from '../chat.js'
import { createGeminiProvider } from '../gemini.js'
import { selectModel } from '../models.js'

test('Gemini uses the supplied model, header, output cap and first visible answer', async () => {
  const model = { ...selectModel(), id: 'test-model', maxOutputTokens: 80, inputPricePerMillion: 1 }
  const generate = createGeminiProvider('test-only', async (url, options) => {
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent')
    assert.equal(options.method, 'POST')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    assert.ok(options.headers['x-goog-api-key'] === 'test-only')
    assert.equal(new Headers(options.headers).has('authorization'), false)
    assert.deepEqual(JSON.parse(options.body), {
      contents: [{ role: 'user', parts: [{ text: 'fixture' }] }],
      generationConfig: { maxOutputTokens: 80 }
    })
    return Response.json({
      candidates: [
        { finishReason: 'STOP', content: { parts: [
          { thought: true, text: 'hidden' }, { text: 'First' }, {}, { text: ' answer' }
        ] } },
        { finishReason: 'STOP', content: { parts: [{ text: 'second' }] } }
      ],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5, thoughtsTokenCount: 5 }
    })
  })
  assert.deepEqual(await generate('fixture', model), {
    text: 'First answer', truncated: false,
    usage: { inputTokens: 100, outputTokens: 10, estimatedUsd: '0.00012500' }
  })
})

test('Gemini partial text stays usable without usage metadata', async () => {
  const generate = createGeminiProvider('fixture', async () => Response.json({
    candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'Partial' }] } }]
  }))
  assert.deepEqual(await callProvider(generate, 'fixture', selectModel()), {
    status: 'success', text: 'Partial', truncated: true, usage: null
  })
})

test('blocked, empty and malformed candidates fail while retaining reported usage', async () => {
  const candidate = { finishReason: 'STOP', content: { parts: [{ text: 'fixture' }] } }
  const usageMetadata = { promptTokenCount: 2 }
  for (const payload of [
    { candidates: [] },
    { candidates: [null] },
    { candidates: [candidate], promptFeedback: { blockReason: 'SAFETY' } },
    { candidates: [{ ...candidate, finishReason: 'SAFETY' }] },
    { candidates: [{ ...candidate, safetyRatings: [{ blocked: true }] }] },
    { candidates: [{ ...candidate, content: { parts: 'invalid' } }] },
    { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ thought: true, text: 'hidden' }] } }] }
  ]) {
    const generate = createGeminiProvider('fixture', async () => Response.json({ ...payload, usageMetadata }))
    assert.deepEqual(await callProvider(generate, 'fixture', selectModel()), {
      status: 'failed', httpStatus: 502,
      usage: { inputTokens: 2, outputTokens: null, estimatedUsd: null }
    })
  }
})

test('Gemini HTTP errors and invalid JSON produce one sanitized failure', async () => {
  for (const [status, expected] of [[200, 502], [400, 502], [429, 503], [503, 503]]) {
    let calls = 0
    const generate = createGeminiProvider('fixture', async () => {
      calls++
      return new Response('invalid provider body', { status })
    })
    const result = await callProvider(generate, 'fixture', selectModel())
    assert.equal(calls, 1)
    assert.deepEqual(result, { status: 'failed', httpStatus: expected, usage: undefined })
  }
})

test('the configured deadline aborts a stalled Gemini call once', async () => {
  let calls = 0
  const generate = createGeminiProvider('fixture', async (url, { signal }) => {
    calls++
    try {
      await sleep(1000, null, { signal })
    } catch {
      signal.throwIfAborted()
    }
    return Response.json({})
  })
  const result = await callProvider(generate, 'fixture', { ...selectModel(), timeoutMs: 25 })
  assert.deepEqual(result, { status: 'timeout', httpStatus: 504 })
  assert.equal(calls, 1)
})
