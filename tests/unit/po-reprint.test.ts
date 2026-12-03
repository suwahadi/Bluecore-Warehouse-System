import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sortReprints, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'

const item = (status: ReprintStatus, at: string): ReprintView => ({ id: `${status}-${at}`, kind: 'label', poId: 'p', number: 'PO.1', producer: 'Cantiga', label: 'Kardus 1', index: 1, reason: 'rusak', by: 'A', at, status, decidedBy: null, decidedAt: null, note: null, version: 1 })

test('urutan pengajuan: Superadmin menunggu dulu, Admin disetujui dulu, terbaru di atas', () => {
  const items = [item('ditolak', '3'), item('menunggu', '1'), item('disetujui', '2'), item('menunggu', '4')]
  assert.deepEqual(sortReprints(items, 'superadmin').map(row => row.id), ['menunggu-4', 'menunggu-1', 'disetujui-2', 'ditolak-3'])
  assert.deepEqual(sortReprints(items, 'admin').map(row => row.id), ['disetujui-2', 'menunggu-4', 'menunggu-1', 'ditolak-3'])
})
