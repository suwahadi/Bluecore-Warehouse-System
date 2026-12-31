export type BatchSize = 'kecil' | 'besar'

export type SheetLayout = { cols: number; rows: number; marginLeft: number; marginTop: number; gapX: number; gapY: number; shiftX: number; shiftY: number }

export type BatchSheet = { name: string; w: number; h: number; pt: number; sheet: { w: number; h: number }; layout: SheetLayout; label: string }

export type SheetKind = 'a3' | 'tj'

export type CutMode = 'halaman' | 'satu'

const sheetOf = (size: BatchSize, short: string, sheet: Omit<BatchSheet, 'label'>): BatchSheet => ({
  ...sheet,
  label: `${size === 'kecil' ? 'Kecil' : 'Besar'} ${sheet.w} × ${sheet.h} mm (${short}, ${sheet.layout.cols * sheet.layout.rows} per lembar)`,
})

const A3 = { w: 297, h: 420 }
const A3_GAP = 2

const a3Sheet = (size: BatchSize, w: number, h: number, pt: number, cols: number, rows: number): BatchSheet =>
  sheetOf(size, 'A3', {
    name: 'Lembar A3 (diecut)',
    w,
    h,
    pt,
    sheet: A3,
    layout: {
      cols,
      rows,
      marginLeft: (A3.w - (cols * w + (cols - 1) * A3_GAP)) / 2,
      marginTop: (A3.h - (rows * h + (rows - 1) * A3_GAP)) / 2,
      gapX: A3_GAP,
      gapY: A3_GAP,
      shiftX: 0,
      shiftY: 0,
    },
  })

const tjSheet = (size: BatchSize, sheet: Omit<BatchSheet, 'label'>): BatchSheet => sheetOf(size, sheet.name, sheet)

export const BATCH_SHEETS: Record<SheetKind, Record<BatchSize, BatchSheet>> = {
  a3: {
    kecil: a3Sheet('kecil', 20, 8, 4.8, 12, 40),
    besar: a3Sheet('besar', 38, 13, 9.2, 6, 26),
  },
  tj: {
    kecil: tjSheet('kecil', {
      name: 'Tom & Jerry No. 112',
      w: 20,
      h: 8,
      pt: 4.8,
      sheet: { w: 210, h: 164 },
      layout: { cols: 9, rows: 16, marginLeft: 6, marginTop: 4, gapX: 2, gapY: 2, shiftX: 0, shiftY: 0 },
    }),
    besar: tjSheet('besar', {
      name: 'Tom & Jerry No. 109',
      w: 38,
      h: 13,
      pt: 9.2,
      sheet: { w: 210, h: 165 },
      layout: { cols: 5, rows: 11, marginLeft: 3.3, marginTop: 4.9, gapX: 3.2, gapY: 1.2, shiftX: 0, shiftY: 0 },
    }),
  },
}

const FULL_SIZE_BN_LENGTH = 17

export const batchFontSize = (sheet: BatchSheet, bn: string): number => sheet.pt * Math.min(1, FULL_SIZE_BN_LENGTH / bn.length)

export const layoutOf = (kind: SheetKind, size: BatchSize, saved: Partial<Record<BatchSize, SheetLayout>>): SheetLayout =>
  kind === 'a3' ? BATCH_SHEETS.a3[size].layout : { ...BATCH_SHEETS.tj[size].layout, ...saved[size] }

export const BATCH_SIZES: readonly BatchSize[] = ['kecil', 'besar']

export const defaultBatchSize = (variant: string): BatchSize => {
  const match = /(\d+(?:[.,]\d+)?)\s*(ml|l|liter|ltr)\b/i.exec(variant)
  const millilitres = match ? Number((match[1] ?? '0').replace(',', '.')) * (/^l/i.test(match[2] ?? '') ? 1000 : 1) : 0
  return millilitres >= 500 ? 'besar' : 'kecil'
}

export const perSheet = (layout: SheetLayout): number => layout.cols * layout.rows

export const slotPosition = (sheet: BatchSheet, layout: SheetLayout, slot: number): { x: number; y: number } => ({
  x: layout.marginLeft + layout.shiftX + (slot % layout.cols) * (sheet.w + layout.gapX),
  y: layout.marginTop + layout.shiftY + Math.floor(slot / layout.cols) * (sheet.h + layout.gapY),
})

export const batchSheetPlan = (
  count: number,
  startAt: number,
  sheet: BatchSheet,
  layout: SheetLayout,
): { perSheet: number; sheets: number; stickers: Array<{ sheet: number; slot: number; x: number; y: number }> } => {
  const size = perSheet(layout)
  const offset = Math.max(1, startAt) - 1
  const stickers = Array.from({ length: count }, (_, index) => {
    const position = offset + index
    const slot = position % size
    return { sheet: Math.floor(position / size), slot, ...slotPosition(sheet, layout, slot) }
  })
  return { perSheet: size, sheets: Math.max(1, Math.ceil((count + offset) / size)), stickers }
}

export type PrintSlot = { x: number; y: number; number: number; text: { bn: string; ed: string } | null }

export type PrintPage = { kind: 'label' | 'diecut'; slots: PrintSlot[]; cuts: Array<{ x: number; y: number }> }

export const batchPrintPages = (input: {
  sheet: BatchSheet
  layout: SheetLayout
  startAt: number
  labels: { bn: string; ed: string; count: number } | null
  cutMode: CutMode
  diecut: boolean
}): PrintPage[] => {
  const { sheet, layout, labels } = input
  const grid = Array.from({ length: perSheet(layout) }, (_, slot) => slotPosition(sheet, layout, slot))
  if (!labels) return [{ kind: 'label', slots: grid.map((position, slot) => ({ ...position, number: slot + 1, text: null })), cuts: [] }]
  const plan = batchSheetPlan(labels.count, input.startAt, sheet, layout)
  const cutEach = input.diecut && input.cutMode === 'satu'
  const pages: PrintPage[] = Array.from({ length: plan.sheets }, (_, page) => {
    const stickers = plan.stickers.filter(item => item.sheet === page)
    return {
      kind: 'label',
      slots: stickers.map(item => ({ x: item.x, y: item.y, number: item.slot + 1, text: { bn: labels.bn, ed: labels.ed } })),
      cuts: cutEach ? stickers.map(item => ({ x: item.x, y: item.y })) : [],
    }
  })
  return input.diecut && input.cutMode === 'halaman' ? [...pages, { kind: 'diecut', slots: [], cuts: grid }] : pages
}
