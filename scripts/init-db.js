import { initSchema } from '../db.js'
import { runCommand } from './command.js'

await runCommand(async db => {
  await initSchema(db)
  console.log('Gateway schema initialized.')
})
