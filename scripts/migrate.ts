import { migrateDatabase } from '../src/server/db/admin'
import { requiredEnv, runScript } from './env'

runScript(async () => {
  await migrateDatabase(requiredEnv('DATABASE_ADMIN_URL'), requiredEnv('DATABASE_URL'))
  return 'Migrasi selesai dan hak akses user aplikasi diperbarui.'
})
