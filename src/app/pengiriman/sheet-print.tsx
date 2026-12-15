'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { documentNonce } from '@/components/workspace/document-nonce'
import { sjFileBase } from '@/domain/shipping/evidence'
import { batchCell, SHEET_COPIES, sheetDate, sheetPages, type ShipmentSheet } from '@/domain/shipping/sheet'

const KOP = '/surat-jalan/kop.jpg'

const SIGNATURES = ['Pengirim,', 'Pengantar / Sopir,', 'Penerima,'] as const

function PoNumber({ value }: { value: string }) {
  const parts = value.split('/')
  return (
    <>
      {parts.map((part, at) => {
        const more = at < parts.length - 1
        return (
          <Fragment key={at}>
            {more ? `${part}/` : part}
            {more && <wbr />}
          </Fragment>
        )
      })}
    </>
  )
}

export function ShipmentSheetPages({ sheet }: { sheet: ShipmentSheet }) {
  const pages = sheetPages(sheet.rows)
  const senderLine = [sheet.sender.address, sheet.sender.phone].filter(Boolean).join(' · ')
  const recipientName = sheet.recipient.contact ? `${sheet.recipient.name} (${sheet.recipient.contact})` : sheet.recipient.name
  const date = sheetDate(sheet.printedAt)
  return (
    <>
      {SHEET_COPIES.flatMap(copy =>
        pages.map(page => (
          <article key={`${copy}-${page.page}`} className="sj-doc sj-sop" aria-label={`Surat jalan ${sheet.number}, ${copy}, halaman ${page.page}`}>
            <img className="sj-kop" src={KOP} alt="" />
            <div className="sj-sheet">
              <p className="sj-copy">{copy}</p>
              <header className="sj-top">
                <div>
                  <strong>{sheet.sender.name}</strong>
                  <span>{senderLine}</span>
                </div>
                <h1>SURAT JALAN</h1>
              </header>
              <dl className="sj-meta">
                <div>
                  <dt>No. Surat</dt>
                  <dd>{sheet.number}</dd>
                </div>
                <div>
                  <dt>Tanggal</dt>
                  <dd>{date}</dd>
                </div>
                <div>
                  <dt>Nomor Batch</dt>
                  <dd>{batchCell(sheet)}</dd>
                </div>
                <div>
                  <dt>Hal</dt>
                  <dd>Pengiriman</dd>
                </div>
              </dl>
              {page.first && (
                <>
                  <div className="sj-parties">
                    <section>
                      <b>DARI (Pengirim)</b>
                      <p>
                        <span>Nama</span>
                        {`: ${sheet.sender.name}`}
                      </p>
                      <p>
                        <span>Alamat</span>
                        {`: ${sheet.sender.address}`}
                      </p>
                      <p>
                        <span>Telp</span>
                        {`: ${sheet.sender.phone}`}
                      </p>
                    </section>
                    <section>
                      <b>KEPADA (Penerima)</b>
                      <p>
                        <span>Nama</span>
                        {`: ${recipientName}`}
                      </p>
                      <p>
                        <span>Alamat</span>
                        {`: ${sheet.recipient.address}`}
                      </p>
                      <p>
                        <span>Telp</span>
                        {`: ${sheet.recipient.phone}`}
                      </p>
                    </section>
                  </div>
                  <p className="sj-lead">Dengan ini dikirimkan barang-barang sebagai berikut:</p>
                </>
              )}
              <table className="sj-table sj-sop-table">
                <colgroup>
                  <col className="c-no" />
                  <col className="c-nama" />
                  <col className="c-jml" />
                  <col className="c-sat" />
                  <col className="c-kardus" />
                  <col className="c-po" />
                </colgroup>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Nama Barang</th>
                    <th>Jumlah</th>
                    <th>Satuan</th>
                    <th>Kardus</th>
                    <th>Nomor PO</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map(({ no, row }) =>
                    row ? (
                      <tr key={no}>
                        <td>{no}</td>
                        <td>{`${row.product} ${row.variant}`}</td>
                        <td>{row.count}</td>
                        <td>Kardus</td>
                        <td>{row.cartons}</td>
                        <td className="sj-po-cell">
                          <PoNumber value={row.poNumber} />
                        </td>
                      </tr>
                    ) : (
                      <tr key={no} className="sj-empty">
                        <td>{no}</td>
                        <td />
                        <td />
                        <td />
                        <td />
                        <td />
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
              {page.last ? (
                <>
                  <div className="sj-catatan">
                    <span>Catatan :</span>
                    <p>{sheet.note ?? ''}</p>
                  </div>
                  <div className="sj-sign3">
                    {SIGNATURES.map(label => (
                      <div key={label}>
                        <span>{label}</span>
                        <i />
                        <small>(  ______________________  )</small>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="sj-cont">Bersambung ke halaman berikutnya.</p>
              )}
              <p className="sj-page-no">{`${sheet.number} · ${copy} · Halaman ${page.page} / ${page.pages}`}</p>
            </div>
          </article>
        )),
      )}
    </>
  )
}

export function SheetPrint({ sheet, onDone }: { sheet: ShipmentSheet | null; onDone: () => void }) {
  const [mounted, setMounted] = useState(false)
  const done = useRef(onDone)

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    done.current = onDone
  }, [onDone])

  useEffect(() => {
    if (!mounted || !sheet) return
    let active = true
    const root = document.documentElement
    const pageStyle = document.createElement('style')
    const title = document.title
    const finish = () => {
      if (!active) return
      active = false
      document.title = title
      window.removeEventListener('afterprint', finish)
      done.current()
    }
    const kop = new Image()
    kop.src = KOP
    kop
      .decode()
      .catch(() => undefined)
      .then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      .then(() => {
        if (!active) return
        pageStyle.nonce = documentNonce(document)
        pageStyle.dataset.printPage = ''
        pageStyle.textContent = '@page{size:A4 portrait;margin:0}'
        document.head.append(pageStyle)
        root.dataset.print = 'surat-jalan'
        document.title = sjFileBase(sheet.number)
        window.addEventListener('afterprint', finish)
        try {
          window.print()
        } finally {
          window.setTimeout(finish, 1500)
        }
      })
    return () => {
      active = false
      document.title = title
      pageStyle.remove()
      delete root.dataset.print
      window.removeEventListener('afterprint', finish)
    }
  }, [mounted, sheet])

  if (!mounted || !sheet) return null
  return createPortal(
    <div className="sj-print" aria-hidden="true">
      <ShipmentSheetPages sheet={sheet} />
    </div>,
    document.body,
  )
}
