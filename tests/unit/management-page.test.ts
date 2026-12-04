import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

test('Produsen & Akun: tab Produsen pindah ke List Produsen, tambah=admin dibaca', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/management/page.tsx'), 'utf8')
  for (const text of ["superadmin: ['users', 'roles']", "redirect('/list-produsen')", 'openAdminFor']) assert.ok(page.includes(text), text)
  assert.equal(existsSync(path.join(process.cwd(), 'src/app/management/producers-tab.tsx')), false)
})
