import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAppHosts } from '@/server/db/admin'

test('host user database bawaan localhost dan 127.0.0.1 bila env kosong', () => {
  assert.deepEqual(parseAppHosts(undefined), ['localhost', '127.0.0.1'])
  assert.deepEqual(parseAppHosts(''), ['localhost', '127.0.0.1'])
})

test('host user database dari env dipisah koma dan dirapikan', () => {
  assert.deepEqual(parseAppHosts('10.88.0.%'), ['10.88.0.%'])
  assert.deepEqual(parseAppHosts(' localhost , 10.88.0.% ,'), ['localhost', '10.88.0.%'])
})

test('host user database yang tidak sah ditolak', () => {
  for (const value of [' , ', "10.88.0.%'", 'a b', 'x;DROP']) assert.throws(() => parseAppHosts(value), /DATABASE_APP_HOSTS/)
})
