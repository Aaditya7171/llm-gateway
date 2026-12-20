import { createUser } from '../db.js'
import { runCommand } from './command.js'

const [name, email, extra] = process.argv.slice(2).map(value => value.trim())

if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || extra !== undefined) {
  console.error('Usage: npm run user:create -- "Name" email@example.com')
  process.exitCode = 1
} else {
  await runCommand(async db => {
    const userId = await createUser(db, name, email)
    console.log(`Created user ID ${userId}.`)
  })
}
