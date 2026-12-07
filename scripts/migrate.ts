import { db } from '../src/server/db/client'
import { migrateDatabase } from '../src/server/db/admin'
import { backfillRecordings } from '../src/server/services/recording-backfill'
import { requiredEnv, runScript } from './env'

runScript(async () => {
  await migrateDatabase(requiredEnv('DATABASE_ADMIN_URL'), requiredEnv('DATABASE_URL'))
  const backfilled = await backfillRecordings(db())
  return `Migrasi selesai dan hak akses user aplikasi diperbarui. Rekaman lama dicatat: ${backfilled.cartons} kardus, ${backfilled.cancellations} pembatalan.`
})
