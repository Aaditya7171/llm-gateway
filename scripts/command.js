import { openDb } from '../db.js'

export function isPositiveInteger(value) {
  return /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647
}

export async function runCommand(command) {
  if (!process.env.DATABASE_URL) {
    console.error('Set DATABASE_URL before running this command.')
    process.exitCode = 1
    return
  }

  let db
  try {
    db = openDb(process.env.DATABASE_URL)
    await command(db)
  } catch (error) {
    if (error.constraint === 'users_email_key') {
      console.error('That email is already registered to an owner.')
    } else if (error.constraint === 'gateway_keys_user_id_fkey') {
      console.error('User ID does not exist.')
    } else {
      console.error('Database command failed. Check the connection and schema.')
    }
    process.exitCode = 1
  } finally {
    await db?.end()
  }
}
