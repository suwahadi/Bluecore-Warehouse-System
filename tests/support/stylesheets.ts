import { createRequire } from 'node:module'

createRequire(__filename).extensions['.css'] = () => undefined
