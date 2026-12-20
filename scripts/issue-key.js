import { issueKey } from '../db.js'
import { isPositiveInteger, runCommand } from './command.js'

const [userId, name, limit, extra] = process.argv.slice(2).map(value => value.trim())

if (!isPositiveInteger(userId) || !name || !isPositiveInteger(limit) || extra !== undefined) {
  console.error('Usage: npm run key:issue -- <user-id> "Label" <request-limit>')
  process.exitCode = 1
} else {
  await runCommand(async db => {
    const { id, key } = await issueKey(db, Number(userId), name, Number(limit))
    console.log(`Created key ID ${id}. Save this key privately. It is shown only once.`)
    console.log(key)
  })
}
