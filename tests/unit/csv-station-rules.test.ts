import { test } from 'node:test'
import assert from 'node:assert/strict'
import { csvCell, toCsv } from '@/domain/csv'
import { AppError } from '@/domain/errors'
import { nextStationCode } from '@/domain/station'

test('sel CSV yang diawali karakter rumus diberi tanda kutip tunggal', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assert.equal(csvCell('+62812'), `"'+62812"`)
  assert.equal(csvCell('-1'), `"'-1"`)
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`)
  assert.equal(csvCell('\tx'), `"'\tx"`)
  assert.equal(csvCell('Fajaruddin'), '"Fajaruddin"')
  assert.equal(csvCell(null), '""')
})

test('CSV memakai BOM dan baris CRLF', () => {
  assert.equal(toCsv([['a', 'b'], [1, 'c,d']]), '﻿"a","b"\r\n"1","c,d"\r\n')
})

test('kode stasiun berikutnya mengambil nomor tertinggi ditambah satu', () => {
  assert.equal(nextStationCode([]), 'ST-01')
  assert.equal(nextStationCode(['ST-01', 'ST-06', 'ST-03']), 'ST-07')
  assert.throws(() => nextStationCode(['ST-99']), (error: unknown) => error instanceof AppError && error.code === 'VALIDATION_FAILED')
})
