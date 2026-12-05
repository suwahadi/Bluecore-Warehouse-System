import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AnnouncementBox } from '@/components/announcements/announcement-box'
import { AnnouncementList } from '@/components/announcements/announcement-list'
import { AnnouncementWriter } from '@/components/announcements/announcement-writer'
import { StaffHome } from '@/app/staff-home'
import { targetsText, type AnnouncementView } from '@/domain/announcements'
import type { AuthContext } from '@/server/sessions'

const TODAY = '2026-12-05'

const item = (overrides: Partial<AnnouncementView> = {}): AnnouncementView => ({
  id: 'a1',
  audience: 'staff',
  text: 'Shift pagi mulai 07.00.',
  until: '2026-12-12',
  at: '2026-12-05T03:00:00.000Z',
  by: 'Admin Cantiga',
  producers: [],
  ...overrides,
})

const CANTIGA = { id: 'p1', name: 'Cantiga' }

const BINA = { id: 'p2', name: 'Bina' }

test('kotak: pengumuman berlaku terbaru, meta, n lain, Lihat semua', () => {
  const html = renderToStaticMarkup(
    createElement(AnnouncementBox, {
      items: [item(), item({ id: 'a2', text: 'Cek kamera.', at: '2026-12-04T03:00:00.000Z' }), item({ id: 'a3', text: 'Lama', until: '2026-12-01' })],
      today: TODAY,
    }),
  )
  for (const text of ['aria-label="Pengumuman"', 'Shift pagi mulai 07.00.', 'Dari Admin Cantiga · 05 Des, 10.00 · berlaku sampai 12 Des 2026 · 1 pengumuman lain', 'Lihat semua']) assert.ok(html.includes(text), text)
  assert.equal(html.includes('Cek kamera.'), false)
})

test('kotak tanpa pengumuman berlaku: Belum ada pengumuman baru., Lihat semua tetap ada bila ada yang lewat', () => {
  const expired = renderToStaticMarkup(createElement(AnnouncementBox, { items: [item({ until: '2026-12-04' })], today: TODAY }))
  assert.ok(expired.includes('Belum ada pengumuman baru.'))
  assert.ok(expired.includes('Lihat semua'))
  const empty = renderToStaticMarkup(createElement(AnnouncementBox, { items: [], today: TODAY }))
  assert.ok(empty.includes('Belum ada pengumuman baru.'))
  assert.equal(empty.includes('Lihat semua'), false)
})

test('daftar: sudah lewat abu-abu, untuk Admin semua produsen / nama, untuk Staf produsennya, tombol Hapus berlabel', () => {
  const html = renderToStaticMarkup(
    createElement(AnnouncementList, {
      items: [
        item({ audience: 'admin', producers: [BINA, CANTIGA], text: 'a'.repeat(50) }),
        item({ id: 'a2', audience: 'admin', producers: [CANTIGA], until: '2026-12-01' }),
        item({ id: 'a3', audience: 'staff', producers: [CANTIGA], by: 'Admin Uji' }),
      ],
      today: TODAY,
      totalProducers: 2,
      onDelete: () => undefined,
    }),
  )
  for (const text of [
    'Admin Cantiga · 05 Des, 10.00 · berlaku sampai 12 Des 2026 · untuk Admin semua produsen',
    'class="is-expired"',
    'Admin Cantiga · 05 Des, 10.00 · sudah lewat (01 Des 2026) · untuk Admin Cantiga',
    'Admin Uji · 05 Des, 10.00 · berlaku sampai 12 Des 2026 · untuk Staf Cantiga',
    `aria-label="Hapus pengumuman: ${'a'.repeat(40)}"`,
  ])
    assert.ok(html.includes(text), text)
  assert.ok(renderToStaticMarkup(createElement(AnnouncementList, { items: [], today: TODAY })).includes('Belum ada pengumuman.'))
  assert.equal(targetsText([CANTIGA, BINA], 3), 'Cantiga, Bina')
  assert.equal(targetsText([CANTIGA, BINA], 2), 'semua produsen')
})

test('tombol tulis memakai label dan kelas', () => {
  const html = renderToStaticMarkup(
    createElement(AnnouncementWriter, { role: 'admin', label: 'Tulis pengumuman staf', className: 'ann-write', producers: [], producerName: 'Cantiga', deletable: [], today: TODAY, until: '2026-12-12' }),
  )
  assert.ok(html.includes('class="ann-write"'))
  assert.ok(html.includes('Tulis pengumuman staf'))
})

test('Beranda Staf memakai kotak pengumuman', () => {
  const session: AuthContext = {
    sessionId: 's1',
    userId: 'u1',
    name: 'Staf Satu',
    username: 'staf.satu',
    role: 'staff',
    producer: { id: 'p1', code: 'CNTG', name: 'Cantiga' },
    stationCode: 'ST-01',
    permissions: [],
    mustChangePassword: false,
    stepUpUntil: null,
    idleExpiresAt: new Date('2026-12-05T05:00:00.000Z'),
    absoluteExpiresAt: new Date('2026-12-05T12:00:00.000Z'),
  }
  const html = renderToStaticMarkup(createElement(StaffHome, { session, packable: 3, now: new Date('2026-12-05T03:00:00.000Z'), announcements: [item()], today: TODAY }))
  assert.ok(html.includes('Shift pagi mulai 07.00.'))
  assert.ok(html.includes('Dari Admin Cantiga'))
})

test('beranda memasang pengumuman untuk tiga peran', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8')
  for (const text of ['announcementFeed(session)', 'deletableAnnouncements(session)', '<AnnouncementBox', '<AnnouncementWriter', 'Tulis pengumuman staf', "import '@/components/announcements/announcements.css'"]) assert.ok(page.includes(text), text)
  const home = readFileSync(path.join(process.cwd(), 'src/app/superadmin-home.tsx'), 'utf8')
  for (const text of ['<AnnouncementWriter', 'Buat pengumuman', 'po-action ann-create']) assert.ok(home.includes(text), text)
})
