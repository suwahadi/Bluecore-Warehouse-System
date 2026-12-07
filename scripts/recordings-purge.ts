import { purgeExpiredRecordings } from '../src/server/services/recording-retention-service'
import { recordingStore } from '../src/server/storage/recordings'
import { runScript } from './env'

runScript(async () => {
  const { purged } = await purgeExpiredRecordings(recordingStore())
  return `Pembersihan rekaman: ${purged} video dihapus karena lewat 90 hari.`
})
