import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import '../../src/server/http-timeouts.cjs'

test('server HTTP aplikasi memberi unggahan video sampai 4 jam, batas header tetap 60 detik', () => {
  const server = http.createServer()
  assert.equal(server.requestTimeout, 4 * 60 * 60 * 1000)
  assert.equal(server.headersTimeout, 60_000)
})
