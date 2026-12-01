export function StickerThumb({ kind }: { kind: 'fulfillment' | 'produksi' }) {
  const fulfillment = kind === 'fulfillment'
  return (
    <div className="obk-thumb-wrap">
      <div className={`obk-thumb is-${kind}`} aria-hidden="true">
        <div className="obk-thumb-banner">{fulfillment ? 'FULFILLMENT' : 'PRODUKSI'}</div>
        <div className="obk-thumb-grid">
          <div className="obk-thumb-img">BAGIAN ATAS</div>
          <div className="obk-thumb-cells">
            <i />
            <i />
            <i className={fulfillment ? '' : 'is-hit'}>
              <span className="obk-thumb-bars" />
              {!fulfillment && <small>BARCODE KARDUS</small>}
            </i>
            <i />
          </div>
          <div className={`obk-thumb-po ${fulfillment ? 'is-hit' : ''}`}>
            <span className="obk-thumb-bars" />
            <small>NOMER PO</small>
          </div>
          <div className="obk-thumb-cells">
            <i />
          </div>
        </div>
      </div>
      <p className="obk-thumb-note">
        <b>{fulfillment ? '← Scan barcode NOMOR PO' : '← Scan BARCODE KARDUS'}</b>
        {fulfillment ? 'Ada di kotak NOMER PO, kanan bawah stiker FULFILLMENT atau PRODUKSI.' : 'Stiker PRODUKSI (banner di kanan), blok kiri dengan tulisan KARDUS i / N.'}
      </p>
    </div>
  )
}
