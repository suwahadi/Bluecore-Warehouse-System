import { parseArgs } from 'node:util'
import { closeDb } from '../src/server/db/client'
import { bootstrapSuperadmin } from '../src/server/services/bootstrap-service'
import { runScript } from './env'

runScript(async () => {
  const { values } = parseArgs({ options: { name: { type: 'string' }, username: { type: 'string' } } })
  if (!values.name || !values.username) throw new Error('Gunakan: npm run bootstrap:superadmin -- --name "Nama Superadmin" --username superadmin')
  try {
    const result = await bootstrapSuperadmin(values.name, values.username)
    return [
      'Superadmin pertama dibuat.',
      `Username: ${result.username}`,
      `Password sementara: ${result.temporaryPassword}`,
      'Password ini hanya ditampilkan sekali dan wajib diganti saat login pertama.',
    ].join('\n')
  } finally {
    await closeDb()
  }
})
