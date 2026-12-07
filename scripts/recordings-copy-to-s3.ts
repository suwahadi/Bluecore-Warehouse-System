import { config } from '../src/server/config'
import { copyRecordings } from '../src/server/services/recording-retention-service'
import { diskRecordingStore } from '../src/server/storage/recordings'
import { s3RecordingStore } from '../src/server/storage/recordings-s3'
import { runScript } from './env'

runScript(async () => {
  const settings = config()
  if (!settings.recordingDir) throw new Error('Folder rekaman belum diatur. Isi RECORDING_DIR di .env.')
  if (!settings.s3) throw new Error('Isian S3_* belum lengkap. Isi S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.')
  const { copied, skipped, mismatched } = await copyRecordings(diskRecordingStore(settings.recordingDir), s3RecordingStore(settings.s3))
  const detail = mismatched.length > 0 ? `: ${mismatched.join(', ')}` : ''
  return `Salin ke S3: ${copied} disalin, ${skipped} sudah ada, ${mismatched.length} tidak cocok${detail}.`
})
