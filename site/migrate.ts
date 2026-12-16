import { getMigrations } from 'better-auth/db/migration'
import { auth } from './auth.ts'

const options = auth().options
try {
  const migration = await getMigrations(options, { throwOnUnsafe: true })
  await migration.runMigrations()
  console.log('Faunus identity schema ready.')
} finally {
  await options.database.end()
}
