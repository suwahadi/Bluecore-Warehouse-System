import { parseAppHosts, setupDatabase } from '../src/server/db/admin'
import { requiredEnv, runScript } from './env'

runScript(async () => {
  await setupDatabase(requiredEnv('DATABASE_ADMIN_URL'), requiredEnv('DATABASE_URL'), parseAppHosts(process.env.DATABASE_APP_HOSTS))
  return 'Database dan user aplikasi siap.'
})
