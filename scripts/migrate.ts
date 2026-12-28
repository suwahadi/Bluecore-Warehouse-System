import { db } from '../src/server/db/client'
import { migrateDatabase, parseAppHosts } from '../src/server/db/admin'
import { backfillLabels } from '../src/server/services/label-backfill'
import { backfillRecordings } from '../src/server/services/recording-backfill'
import { requiredEnv, runScript } from './env'

runScript(async () => {
  await migrateDatabase(requiredEnv('DATABASE_ADMIN_URL'), requiredEnv('DATABASE_URL'), parseAppHosts(process.env.DATABASE_APP_HOSTS))
  const recordings = await backfillRecordings(db())
  const labels = await backfillLabels(db())
  return [
    'Migrasi selesai dan hak akses user aplikasi diperbarui.',
    `Rekaman lama dicatat: ${recordings.cartons} kardus, ${recordings.cancellations} pembatalan.`,
    `Label lama dilengkapi: ${labels.cartons} kardus, ${labels.jobs} PO, ${labels.requests} pengajuan cetak ulang.`,
  ].join(' ')
})
