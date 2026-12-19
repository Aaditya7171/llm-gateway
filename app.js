import express from 'express'

export const app = express()

function getHealth(request, response) {
  response.json({ status: 'ok' })
}

app.get('/health', getHealth)
