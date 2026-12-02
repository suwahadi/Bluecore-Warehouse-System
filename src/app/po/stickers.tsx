import { code128Bars, code128DigitBars, ean13Bars } from '@/domain/po/barcode'
import type { StickerData } from '@/server/services/production-service'
import { barcodePath, boxDimensionText, stickerBarcodes, weightCell, type StickerKind } from './sticker-logic'

function BarcodeSymbol({ bits, height, label, module = 0.375 }: { bits: string; height: number; label: string; module?: number }) {
  return (
    <svg role="img" aria-label={label} width={`${(bits.length * module).toFixed(3)}mm`} height={`${height}mm`} viewBox={`0 0 ${bits.length} 100`} preserveAspectRatio="none" shapeRendering="crispEdges">
      <path d={barcodePath(bits)} fill="#000" />
    </svg>
  )
}

function ProductBarcode({ code }: { code: string }) {
  const bits = ean13Bars(code)
  if (!bits) return null
  return (
    <div className="ol-ean">
      <BarcodeSymbol bits={bits} height={17.6} label={`EAN-13 ${code}`} />
      <div className="ol-digits">
        <i>{code[0]}</i>
        <span>{code.slice(1, 7)}</span>
        <span>{code.slice(7)}</span>
      </div>
    </div>
  )
}

function CartonBarcode({ code, index, total }: { code: string | null; index: number; total: number }) {
  const bits = code ? code128DigitBars(code) : null
  if (!code || !bits) return <b className="ol-kardus">Kode kardus belum bisa dibuat</b>
  return (
    <div className="ol-kcode">
      <BarcodeSymbol bits={bits} height={12} label={`Barcode kardus ${code}`} />
      <span className="ol-kcode-text">{code}</span>
      <b className="ol-kardus">{`KARDUS ${index} / ${total}`}</b>
    </div>
  )
}

export function CartonSticker({ sticker, kind }: { sticker: StickerData; kind: StickerKind }) {
  const produksi = kind === 'PRODUKSI'
  const codes = stickerBarcodes(sticker, kind)
  const poBits = codes.po ? code128Bars(codes.po) : null
  const weight = weightCell(sticker.weightGrams)
  const banner = (
    <div className="ol-banner ol-vbanner">
      <span>{kind}</span>
    </div>
  )
  return (
    <article className={`ol ol-v2 is-${produksi ? 'produksi' : 'fulfillment'}`} aria-label={`Label ${kind} ${sticker.number} kardus ${sticker.index}`} data-resi={sticker.code}>
      {!produksi && banner}
      <div className="ol-body">
        <div className="ol-right">
          <div className="ol-r ol-logo">
            <img src="/label/bagian-atas.png" alt="Bluecore. Isi cairan yang mudah pecah. Mudah bocor." />
          </div>
          <div className="ol-r ol-h1 ol-b">PRODUKSI OLEH</div>
          <div className="ol-r ol-h5 ol-v">{sticker.producerLabel}</div>
          <div className="ol-r ol-h1 ol-b">NOMER PO</div>
          <div className="ol-r ol-h6 ol-po">
            <div>
              {poBits && codes.po && <BarcodeSymbol bits={poBits} height={9.4} module={0.25} label={`Barcode nomor PO ${codes.po}`} />}
              <strong>{sticker.number}</strong>
            </div>
          </div>
        </div>
        <div className="ol-left">
          <div className="ol-r ol-h1">NAMA PRODUK</div>
          <div className={`ol-r ol-h2 ol-name ${sticker.product.length > 22 ? 'is-long' : ''}`}>{sticker.product}</div>
          <div className="ol-rr ol-h1">
            <div>SIZE / GRAMASI</div>
            <div>ISI DALAM 1 DUS</div>
          </div>
          <div className="ol-rr ol-h3">
            <div>{sticker.variant}</div>
            <div>{sticker.qty} pcs</div>
          </div>
          <div className="ol-r ol-h1">KARDUS YANG DIPAKAI</div>
          <div className="ol-r ol-h4 ol-v ol-dims">{boxDimensionText(sticker.box) ?? ''}</div>
          <div className="ol-r ol-h1">{produksi ? 'BARCODE KARDUS' : 'BARCODE PRODUK'}</div>
          <div className="ol-r ol-bc">{produksi ? <CartonBarcode code={codes.carton} index={sticker.index} total={sticker.total} /> : codes.product && <ProductBarcode code={codes.product} />}</div>
          <div className="ol-r ol-h1 ol-b">BERAT KARDUS</div>
          <div className={weight.className}>{weight.text}</div>
          <div className="ol-rr ol-h1">
            <div>BATCH NUMBER</div>
            <div>EXP DATE</div>
          </div>
          <div className="ol-rr ol-h6 ol-v">
            <div>
              <span>{sticker.bn}</span>
            </div>
            <div>{sticker.ed}</div>
          </div>
        </div>
      </div>
      {produksi && banner}
    </article>
  )
}

export function StickerPair({ sticker }: { sticker: StickerData }) {
  return (
    <>
      <CartonSticker sticker={sticker} kind="FULFILLMENT" />
      <CartonSticker sticker={sticker} kind="PRODUKSI" />
    </>
  )
}
