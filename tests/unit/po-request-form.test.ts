import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RequestForm } from '@/app/po/carton-table'

const noop = () => undefined

const submitButton = (html: string): string => html.match(/<button type="submit"[^>]*>[^<]*<\/button>/)?.[0] ?? ''

test('form pengajuan cetak ulang mengunci tombol kirim selama permintaan berjalan, supaya tidak terkirim dua kali', () => {
  const html = renderToStaticMarkup(createElement(RequestForm, { label: 'Ajukan cetak ulang surat jalan SJ/CNTG/12-2026/001', busy: true, onCancel: noop, onSubmit: noop }))
  assert.match(submitButton(html), /disabled=""/)
  assert.match(submitButton(html), />Mengirim…</)
})

test('form pengajuan cetak ulang yang tidak sibuk menampilkan tombol Ajukan ke Superadmin', () => {
  const html = renderToStaticMarkup(createElement(RequestForm, { label: 'Ajukan cetak ulang kardus 2', busy: false, onCancel: noop, onSubmit: noop }))
  assert.match(submitButton(html), />Ajukan ke Superadmin</)
})
