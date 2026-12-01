import { setupDatabase } from '../src/server/db/admin'
import { requiredEnv, runScript } from './env'

runScript(async () => {
  await setupDatabase(requiredEnv('DATABASE_ADMIN_URL'), requiredEnv('DATABASE_URL'))
  return 'Database dan user aplikasi siap.'
})
