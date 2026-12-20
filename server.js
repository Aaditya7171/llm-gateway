import { createApp } from './app.js'
import { openDb } from './db.js'
import { createGeminiProvider } from './gemini.js'

const port = process.env.PORT || 3000
const apiKey = process.env.GEMINI_API_KEY?.trim()
const generate = apiKey ? createGeminiProvider(apiKey) : undefined
let db
if (process.env.DATABASE_URL) {
  try {
    db = openDb(process.env.DATABASE_URL)
    db.on('error', () => console.error('Database connection failed.'))
  } catch {
    console.error('Invalid database configuration.')
  }
}

const app = createApp({ db, generate })
const server = app.listen(port, () => {
  console.log(`RentOk gateway listening on port ${port}`)
})

function shutdown() {
  server.close(() => db?.end())
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
