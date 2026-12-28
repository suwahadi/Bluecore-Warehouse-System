import { test } from 'node:test'
import assert from 'node:assert/strict'
import { awaitsDecision, watchDecision } from '@/app/po/decision-refresh'
import { sendPrint } from '@/app/po/send-print'
import type { ApiResult } from '@/lib/api-client'

const server = (sent: ApiResult, fresh: ApiResult = { ok: true, status: 200, data: { purchaseOrder: { id: 'po-1', reprints: [{ pending: [20, 21] }] } } }) => {
  const calls: string[] = []
  return {
    calls,
    send: async (path: string, method: string, body?: unknown): Promise<ApiResult> => {
      calls.push(`${method} ${path} ${JSON.stringify(body)}`)
      return sent
    },
    get: async (path: string): Promise<ApiResult> => {
      calls.push(`GET ${path}`)
      return fresh
    },
  }
}

test('cetak berhasil meneruskan stiker dan detail dari jawaban server', async () => {
  const data = { purchaseOrder: { id: 'po-1' }, stickers: [{ code: 'A' }], message: '1 label dikirim ke dialog cetak.' }
  const api = server({ ok: true, status: 200, data })
  assert.deepEqual(await sendPrint(api, 'po-1', { requestId: 'r-1', issue: 1 }), { kind: 'printed', detail: data.purchaseOrder, stickers: data.stickers, message: data.message })
  assert.deepEqual(api.calls, ['POST /api/v1/purchase-orders/po-1/prints {"requestId":"r-1","issue":1}'])
})

test('cetak yang ditolak memuat ulang detail, supaya pertanyaan Tercetak sampai kardus berapa ikut tampil', async () => {
  const message = 'Isi dulu: tercetak sampai kardus berapa?'
  const api = server({ ok: false, status: 400, data: { error: { code: 'VALIDATION_FAILED', message } } })
  assert.deepEqual(await sendPrint(api, 'po-1', { requestId: 'r-1', issue: 1 }), { kind: 'failed', message, detail: { id: 'po-1', reprints: [{ pending: [20, 21] }] } })
  assert.equal(api.calls.at(-1), 'GET /api/v1/purchase-orders/po-1')
})

test('jawaban cetak yang hilang di jaringan juga memuat ulang detail; tanpa jaringan detail lama tetap dipakai', async () => {
  const lost: ApiResult = { ok: false, status: 0, data: null }
  const back = await sendPrint(server(lost), 'po-1', { from: 1, to: 2, issue: 1 })
  assert.equal(back.kind === 'failed' && back.detail?.id, 'po-1')
  const offline = await sendPrint(server(lost, lost), 'po-1', { from: 1, to: 2, issue: 1 })
  assert.equal(offline.kind === 'failed' && offline.detail, null)
})

test('sesi yang habis saat mencetak atau memuat ulang kembali ke login', async () => {
  const expired: ApiResult = { ok: false, status: 401, data: null }
  assert.deepEqual(await sendPrint(server(expired), 'po-1', { from: 1, to: 2, issue: 1 }), { kind: 'session-lost' })
  assert.deepEqual(await sendPrint(server({ ok: false, status: 400, data: null }, expired), 'po-1', { from: 1, to: 2, issue: 1 }), { kind: 'session-lost' })
})

test('hanya Admin dengan pengajuan menunggu yang memantau keputusan', () => {
  assert.equal(awaitsDecision('admin', [{ status: 'dipakai' }, { status: 'menunggu' }]), true)
  assert.equal(awaitsDecision('admin', [{ status: 'disetujui' }]), false)
  assert.equal(awaitsDecision('superadmin', [{ status: 'menunggu' }]), false)
})

test('keputusan dimuat tiap 30 detik dan saat tab dibuka lagi, tidak saat tab tersembunyi', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const listeners = new Set<() => void>()
  const page = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: (_: string, listener: () => void) => void listeners.add(listener), removeEventListener: (_: string, listener: () => void) => void listeners.delete(listener) }
  let loads = 0
  const stop = watchDecision(() => (loads += 1), page)
  t.mock.timers.tick(30_000)
  assert.equal(loads, 1)
  page.visibilityState = 'hidden'
  t.mock.timers.tick(30_000)
  assert.equal(loads, 1)
  page.visibilityState = 'visible'
  listeners.forEach(listener => listener())
  assert.equal(loads, 2)
  stop()
  t.mock.timers.tick(60_000)
  assert.deepEqual([loads, listeners.size], [2, 0])
})
