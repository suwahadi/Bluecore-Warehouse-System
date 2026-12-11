import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConfirmForm } from '@/app/data/import-review'
import { ErrorNotice } from '@/app/packing/error-notice'

const PROBLEM = 'Kolom Qty kosong di baris 4.'

const confirm = (problems: string[]) =>
  renderToStaticMarkup(
    createElement(ConfirmForm, {
      title: 'Periksa impor',
      facts: [['File', 'master-po.xlsx']],
      problems,
      warnings: [],
      busy: false,
      error: '',
      password: '',
      onPassword: () => undefined,
      onCancel: () => undefined,
      onSave: () => undefined,
      saveLabel: 'Setujui Perubahan',
    }),
  )

test('layar periksa impor menaruh banner Perubahan Belum Bisa Disimpan di paling atas', () => {
  const markup = confirm([PROBLEM])
  assert.match(markup, /^<form class="ds-confirm"><div role="alert" class="sa-error save-problems"><p class="save-problems-title"><svg[^>]*>.*?<\/svg>Perubahan Belum Bisa Disimpan<\/p><ul><li>Kolom Qty kosong di baris 4\.<\/li><\/ul><\/div><h3>Periksa impor<\/h3>/)
  assert.ok(!markup.includes('Setujui Perubahan'))
})

test('impor tanpa masalah menampilkan tombol Setujui Perubahan tanpa banner', () => {
  const markup = confirm([])
  assert.ok(!markup.includes('save-problems'))
  assert.match(markup, /<button type="submit" class="is-primary" disabled="">.*Setujui Perubahan<\/button>/)
})

test('galat kios saat siaga tampil sebagai banner merah dengan ikon, sama seperti galat scan', () => {
  assert.equal(
    renderToStaticMarkup(createElement(ErrorNotice, { text: 'Label kardus ini belum dicetak admin atau milik produsen lain.' })).replace(/<svg[^>]*>.*?<\/svg>/, '<svg/>'),
    '<div class="scan-notice obk-tone-error" role="alert"><svg/><strong>Label kardus ini belum dicetak admin atau milik produsen lain.</strong></div>',
  )
})
