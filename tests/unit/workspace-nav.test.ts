import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navFor } from '@/components/workspace/nav'
import { permissionsFor } from '@/domain/permissions'

test('superadmin melihat Beranda, Master PO, Stok Produsen, Pengiriman, lalu List Produsen, Produsen & Akun, SOP, dan Hubungkan Data', () => {
  const groups = navFor('superadmin', permissionsFor('superadmin'))
  assert.deepEqual(groups.map(group => [group.caption, group.items.map(item => [item.href, item.label])]), [
    ['WORKSPACE', [['/', 'Beranda'], ['/po', 'Master PO'], ['/produsen', 'Stok Produsen'], ['/pengiriman', 'Pengiriman'], ['/videos', 'Arsip Video']]],
    ['PENGELOLAAN', [['/list-produsen', 'List Produsen'], ['/management', 'Produsen & Akun'], ['/sop', 'SOP'], ['/data', 'Hubungkan Data']]],
  ])
})

test('admin melihat Packing di PROCESSING menuju /station', () => {
  const groups = navFor('admin', permissionsFor('admin'))
  assert.deepEqual(groups.map(group => [group.caption, group.items.map(item => [item.href, item.label])]), [
    ['WORKSPACE', [['/', 'Dashboard'], ['/po', 'PO'], ['/pengiriman', 'Pengiriman'], ['/monitor', 'Monitor'], ['/videos', 'Arsip Video'], ['/reports', 'Laporan Tim']]],
    ['PROCESSING', [['/station', 'Packing']]],
    ['PENGELOLAAN', [['/management', 'Akun & Stasiun'], ['/sop', 'SOP']]],
  ])
})

test('staf tidak mendapat menu pengelolaan, kelompok kosong dibuang', () => {
  assert.deepEqual(navFor('staff', permissionsFor('staff')).map(group => group.caption), ['WORKSPACE'])
})

test('menu tanpa izin yang cocok tidak tampil walau perannya sama', () => {
  assert.deepEqual(navFor('superadmin', ['home.view']).flatMap(group => group.items.map(item => item.href)), ['/'])
})

test('menu PO kuning tepat setelah Beranda atau Dashboard', () => {
  assert.deepEqual(navFor('superadmin', permissionsFor('superadmin'))[0]?.items.map(item => [item.label, item.href, item.tone ?? null]), [['Beranda', '/', null], ['Master PO', '/po', 'po'], ['Stok Produsen', '/produsen', null], ['Pengiriman', '/pengiriman', null], ['Arsip Video', '/videos', null]])
  assert.deepEqual(navFor('admin', permissionsFor('admin'))[0]?.items.map(item => item.label), ['Dashboard', 'PO', 'Pengiriman', 'Monitor', 'Arsip Video', 'Laporan Tim'])
  assert.ok(!navFor('staff', permissionsFor('staff')).some(group => group.items.some(item => item.href === '/po')))
})

test('menu Pengiriman sesudah PO (Superadmin: sesudah Stok Produsen) untuk Superadmin dan Admin, tidak untuk Staf', () => {
  const workspace = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).find(group => group.caption === 'WORKSPACE')?.items.map(item => item.href)
  assert.deepEqual(workspace('superadmin'), ['/', '/po', '/produsen', '/pengiriman', '/videos'])
  assert.deepEqual(workspace('admin'), ['/', '/po', '/pengiriman', '/monitor', '/videos', '/reports'])
  assert.equal(workspace('staff')?.includes('/pengiriman'), false)
})

test('menu Monitor sesudah Pengiriman hanya untuk Admin', () => {
  const hrefs = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).flatMap(group => group.items.map(item => item.href))
  assert.deepEqual(hrefs('admin').slice(0, 4), ['/', '/po', '/pengiriman', '/monitor'])
  assert.equal(hrefs('superadmin').includes('/monitor'), false)
  assert.equal(hrefs('staff').includes('/monitor'), false)
})

test('menu Laporan Tim sesudah Monitor dan Arsip Video hanya untuk Admin', () => {
  const hrefs = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).flatMap(group => group.items.map(item => item.href))
  assert.deepEqual(hrefs('admin').slice(3, 6), ['/monitor', '/videos', '/reports'])
  assert.equal(hrefs('superadmin').includes('/reports'), false)
  assert.equal(hrefs('staff').includes('/reports'), false)
})

test('menu Stok Produsen sesudah Master PO hanya untuk Superadmin', () => {
  const hrefs = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).flatMap(group => group.items.map(item => item.href))
  assert.deepEqual(hrefs('superadmin').slice(1, 3), ['/po', '/produsen'])
  assert.equal(hrefs('admin').includes('/produsen'), false)
  assert.equal(hrefs('staff').includes('/produsen'), false)
})

test('menu Arsip Video sesudah Monitor (Superadmin: sesudah Pengiriman) untuk Superadmin dan Admin, tidak untuk Staf', () => {
  const labels = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).flatMap(group => group.items.map(item => item.label))
  const admin = labels('admin')
  assert.equal(admin.indexOf('Arsip Video'), admin.indexOf('Monitor') + 1)
  assert.equal(admin.indexOf('Laporan Tim'), admin.indexOf('Arsip Video') + 1)
  const superadmin = labels('superadmin')
  assert.equal(superadmin.indexOf('Arsip Video'), superadmin.indexOf('Pengiriman') + 1)
  assert.equal(labels('staff').includes('Arsip Video'), false)
})

test('menu SOP di PENGELOLAAN untuk Superadmin dan Admin, tidak untuk Staf', () => {
  const hrefs = (role: 'superadmin' | 'admin' | 'staff') => navFor(role, permissionsFor(role)).flatMap(group => group.items.map(item => item.href))
  assert.ok(hrefs('superadmin').includes('/sop'))
  assert.ok(hrefs('admin').includes('/sop'))
  assert.equal(hrefs('staff').includes('/sop'), false)
})
