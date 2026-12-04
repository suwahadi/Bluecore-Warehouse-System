import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8')

const desktopRules = (css: string): string => {
  const start = css.indexOf('@media (min-width:1001px){')
  assert.ok(start >= 0, '@media (min-width:1001px) tidak ada di packing-adjust.css')
  let depth = 0
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    if (css[index] === '}') depth -= 1
    if (depth === 0) return css.slice(start, index + 1)
  }
  return css.slice(start)
}

test('kolom kanan kios berisi judul kamera, kamera, folder rekaman, lalu daftar kardus', () => {
  const station = read('src/app/packing/station.tsx')
  const aside = station.slice(station.indexOf('<aside className="kiosk-aside">'), station.indexOf('</aside>'))
  const order = ['className="pk-camera-title"', '<CameraPanel', '<FolderSetup', '<PoCartonsPanel'].map(marker => aside.indexOf(marker))
  assert.ok(order.every(position => position >= 0), `urutan isi aside: ${order.join(', ')}`)
  assert.deepEqual([...order].sort((a, b) => a - b), order)
})

test('kolom kanan kios desktop memberi satu baris untuk tiap isi, kamera menyusut supaya daftar kardus tetap terlihat', () => {
  const desktop = desktopRules(read('src/app/packing/packing-adjust.css'))
  assert.ok(desktop.includes('.kiosk-v1.obk-kiosk .kiosk-aside{grid-template-rows:auto minmax(160px,34dvh) auto minmax(140px,1fr)!important}'))
  assert.ok(desktop.includes('.kiosk-v1.obk-kiosk .kiosk-aside .camera-live-panel{height:100%;min-height:0}'))
  assert.ok(desktop.includes('.kiosk-v1.obk-kiosk .kiosk-aside .camera-preview{flex:1 1 0;min-height:0;max-height:none;aspect-ratio:auto!important}'))
  assert.ok(desktop.includes('.kiosk-v1.obk-kiosk .kiosk-aside .obk-po-cartons{min-height:0}'))
})

test('kotak Kardus hari ini di kios desktop menyusut ke barisnya; Selesai dan Pending menggulir sendiri', () => {
  const desktop = desktopRules(read('src/app/packing/packing-adjust.css'))
  assert.ok(desktop.includes('.kiosk-v1.obk-kiosk .kiosk-aside .obk-resi-part{min-height:0}'))
})
