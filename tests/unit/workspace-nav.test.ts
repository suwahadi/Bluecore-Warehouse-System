import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navFor } from '@/components/workspace/nav'
import { permissionsFor } from '@/domain/permissions'

test('superadmin melihat Beranda, Master PO, Produsen & Akun, lalu Hubungkan Data', () => {
  const groups = navFor('superadmin', permissionsFor('superadmin'))
  assert.deepEqual(groups.map(group => [group.caption, group.items.map(item => [item.href, item.label])]), [
    ['WORKSPACE', [['/', 'Beranda'], ['/po', 'Master PO']]],
    ['PENGELOLAAN', [['/management', 'Produsen & Akun'], ['/data', 'Hubungkan Data']]],
  ])
})

test('admin melihat Packing di PROCESSING menuju /station', () => {
  const groups = navFor('admin', permissionsFor('admin'))
  assert.deepEqual(groups.map(group => [group.caption, group.items.map(item => [item.href, item.label])]), [
    ['WORKSPACE', [['/', 'Dashboard'], ['/po', 'PO']]],
    ['PROCESSING', [['/station', 'Packing']]],
    ['PENGELOLAAN', [['/management', 'Akun & Stasiun']]],
  ])
})

test('staf tidak mendapat menu pengelolaan, kelompok kosong dibuang', () => {
  assert.deepEqual(navFor('staff', permissionsFor('staff')).map(group => group.caption), ['WORKSPACE'])
})

test('menu tanpa izin yang cocok tidak tampil walau perannya sama', () => {
  assert.deepEqual(navFor('superadmin', ['home.view']).flatMap(group => group.items.map(item => item.href)), ['/'])
})

test('menu PO kuning tepat setelah Beranda atau Dashboard', () => {
  assert.deepEqual(navFor('superadmin', permissionsFor('superadmin'))[0]?.items.map(item => [item.label, item.href, item.tone ?? null]), [['Beranda', '/', null], ['Master PO', '/po', 'po']])
  assert.deepEqual(navFor('admin', permissionsFor('admin'))[0]?.items.map(item => item.label), ['Dashboard', 'PO'])
  assert.ok(!navFor('staff', permissionsFor('staff')).some(group => group.items.some(item => item.href === '/po')))
})
