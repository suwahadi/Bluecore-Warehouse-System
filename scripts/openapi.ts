import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildOpenApi, loadApiRoutes, toYaml } from '../src/server/openapi'
import { runScript } from './env'

export const OPENAPI_FILE = path.resolve(process.cwd(), '..', 'docs', 'api-v1.yaml')

runScript(async () => {
  const routes = await loadApiRoutes(path.join(process.cwd(), 'src', 'app'))
  writeFileSync(OPENAPI_FILE, toYaml(buildOpenApi(routes)))
  return `Kontrak ${routes.length} operasi ditulis ke ${OPENAPI_FILE}`
})
