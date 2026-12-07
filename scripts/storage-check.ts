import { config } from '../src/server/config'
import { checkStorage, formatCheckReport } from '../src/server/storage/storage-check'
import { runScript } from './env'

runScript(async () => {
  const settings = config().s3
  if (!settings) throw new Error('Isian S3_* belum lengkap. Isi S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.')
  const report = await checkStorage(settings, { fullSize: process.argv.includes('--ukuran-penuh') })
  if (!report.ok) throw new Error(formatCheckReport(report))
  return formatCheckReport(report)
})
