import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createApp } from '../app.js'

test('GET /health returns 200 and a public status without credentials', async () => {
  const server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const { port } = server.address()
    const response = await fetch(`http://127.0.0.1:${port}/health`)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
  } finally {
    server.close()
    await once(server, 'close')
  }
})
