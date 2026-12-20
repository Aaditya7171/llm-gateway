import { getUserUsage } from '../db.js'
import { isPositiveInteger, runCommand } from './command.js'

const [userId, extra] = process.argv.slice(2)

if (!isPositiveInteger(userId) || extra !== undefined) {
  console.error('Usage: npm run user:usage -- <user-id>')
  process.exitCode = 1
} else {
  await runCommand(async db => {
    const usage = await getUserUsage(db, Number(userId))
    if (!usage) {
      console.error('User ID does not exist.')
      process.exitCode = 1
      return
    }

    console.log(`User ID ${usage.id} including revoked keys`)
    console.log(`Attempts: ${usage.attempts}`)
    console.log(`Unpriced attempts: ${usage.unpriced}`)
    const amount = usage.attempts === '0' ? '0.00000000' : usage.known_usd
    console.log(`Estimated USD for priced attempts: ${amount ?? 'unknown'}`)
  })
}
