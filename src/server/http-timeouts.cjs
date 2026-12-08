const http = require('node:http')

const UPLOAD_REQUEST_TIMEOUT_MS = 4 * 60 * 60 * 1000
const createServer = http.createServer

http.createServer = (...args) => {
  const server = createServer(...args)
  server.requestTimeout = UPLOAD_REQUEST_TIMEOUT_MS
  return server
}
