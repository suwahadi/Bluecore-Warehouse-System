import { config } from '../src/server/config'
import { copyEvidenceFiles } from '../src/server/services/evidence-copy-service'
import { copyRecordings } from '../src/server/services/recording-retention-service'
import { diskEvidenceStore } from '../src/server/storage/evidence'
import { s3EvidenceStore } from '../src/server/storage/evidence-s3'
import { diskRecordingStore } from '../src/server/storage/recordings'
import { s3RecordingStore } from '../src/server/storage/recordings-s3'
import { runScript } from './env'

const listed = (ids: string[]): string => (ids.length > 0 ? ` (${ids.join(', ')})` : '')

runScript(async () => {
  const settings = config()
  if (!settings.recordingDir) throw new Error('Folder rekaman belum diatur. Isi RECORDING_DIR di .env.')
  if (!settings.suratJalanDir) throw new Error('Folder file surat jalan belum diatur. Isi SURAT_JALAN_DIR di .env.')
  if (!settings.s3) throw new Error('Isian S3_* belum lengkap. Isi S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.')
  const videos = await copyRecordings(diskRecordingStore(settings.recordingDir), s3RecordingStore(settings.s3))
  const evidence = await copyEvidenceFiles(diskEvidenceStore(settings.suratJalanDir), s3EvidenceStore(settings.s3))
  return [
    'Salin ke S3.',
    `Video: ${videos.copied} disalin, ${videos.skipped} sudah ada, ${videos.mismatched.length} tidak cocok${listed(videos.mismatched)}.`,
    `Surat jalan: ${evidence.copied} disalin, ${evidence.skipped} sudah ada, ${evidence.mismatched.length} tidak cocok${listed(evidence.mismatched)}, ${evidence.missing.length} hilang di disk${listed(evidence.missing)}.`,
  ].join(' ')
})
