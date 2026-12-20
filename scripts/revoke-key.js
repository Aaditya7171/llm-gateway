import { revokeKey } from '../db.js'
import { isPositiveInteger, runCommand } from './command.js'

const [keyId, extra] = process.argv.slice(2)

if (!isPositiveInteger(keyId) || extra !== undefined) {
  console.error('Usage: npm run key:revoke -- <key-id>')
  process.exitCode = 1
} else {
  await runCommand(async db => {
    const revoked = await revokeKey(db, Number(keyId))
    if (revoked) {
      console.log(`Revoked key ID ${keyId}.`)
    } else {
      console.error('No active key found for that ID.')
      process.exitCode = 1
    }
  })
}
