import assert from 'node:assert/strict'
import test from 'node:test'
import { readUsage } from '../cost.js'
import { selectModel } from '../models.js'
import { routeMessage } from '../router.js'

test('routine requests and model names stay on the economy tier', () => {
  for (const message of ['What is SQL?', 'Use gemini-3.8-flash', 'A debugger is a tool.']) {
    const result = routeMessage(message)
    assert.deepEqual(result, { tier: 'economy', score: 0, reason: 'No complexity signals' })
    assert.equal(selectModel(result.tier).id, 'gemini-3.5-flash-lite')
  }
  assert.equal(routeMessage('x'.repeat(4000)).score, 1)
})

test('the length boundary moves a two-point task to three only above 1000', () => {
  const message = 'Review the architecture '.padEnd(1000, 'x')
  const below = routeMessage(message)
  assert.equal(below.score, 2)
  assert.equal(below.tier, 'economy')
  const above = routeMessage(message + 'x')
  assert.equal(above.score, 3)
  assert.equal(above.tier, 'capable')
  assert.equal(selectModel(above.tier).id, 'gemini-3.8-flash')
})

test('fenced code counts once without scoring words inside the code', () => {
  const code = '```js\nconst debug = "architecture"\n```\n~~~\nthen test\n~~~'
  assert.deepEqual(routeMessage(code), { tier: 'economy', score: 2, reason: 'Fenced code' })
  assert.equal(routeMessage('```  ```').score, 0)
  assert.equal(routeMessage('```unclosed').score, 0)
  assert.deepEqual(routeMessage('DEBUG this function\n' + code), {
    tier: 'capable', score: 4, reason: 'Fenced code, Debugging or optimization'
  })
})

test('numbered and linked tasks add one point with deterministic reasons', () => {
  for (const message of ['1. Optimize SQL\n2. Explain why', 'Optimise SQL, then explain why']) {
    const result = routeMessage(message)
    assert.deepEqual(result, { tier: 'capable', score: 3, reason: 'Debugging or optimization, Multiple tasks' })
    assert.deepEqual(routeMessage(message), result)
  }
  assert.equal(routeMessage('Compare apples and pears').score, 0)
})

test('repeating signals cannot inflate the maximum score or echo private text', () => {
  const result = routeMessage('Debug debug. Architecture trade-offs.\n- A\n- B\n~~~x~~~\n' + 'private'.repeat(200))
  assert.equal(result.score, 8)
  assert.equal(result.tier, 'capable')
  assert.ok(!result.reason.includes('private'))
  assert.equal(routeMessage('Debug debug debugging optimization').score, 2)
})

test('Flash pricing changes at the UTC boundary without changing routes or prior quotes', () => {
  const january = Date.UTC(2027, 0, 1)
  const before = selectModel('capable', january - 1)
  const after = selectModel('capable', january)
  const counts = { promptTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 10 }
  assert.equal(before.id, after.id)
  assert.equal(readUsage(after, counts).estimatedUsd, '0.00060000')
  assert.equal(readUsage(before, counts).estimatedUsd, '0.00030000')
  for (const time of [january - 1, january]) {
    const economy = selectModel('economy', time)
    assert.equal(readUsage(economy, counts).estimatedUsd, '0.00018000')
    assert.equal(economy.timeoutMs, selectModel('capable', time).timeoutMs)
    assert.equal(economy.maxOutputTokens, selectModel('capable', time).maxOutputTokens)
  }
})
