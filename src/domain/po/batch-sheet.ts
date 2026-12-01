export type BatchSize = 'kecil' | 'besar'

export type SheetLayout = { cols: number; rows: number; marginLeft: number; marginTop: number; gapX: number; gapY: number; shiftX: number; shiftY: number }

export type BatchSheet = { name: string; w: number; h: number; pt: number; sheet: { w: number; h: number }; layout: SheetLayout; label: string }

const sheetOf = (size: BatchSize, sheet: Omit<BatchSheet, 'label'>): BatchSheet => ({
  ...sheet,
  label: `${size === 'kecil' ? 'Kecil' : 'Besar'} ${sheet.w} × ${sheet.h} mm (${sheet.name}, ${sheet.layout.cols * sheet.layout.rows} per lembar)`,
})

export const BATCH_SHEETS: Record<BatchSize, BatchSheet> = {
  kecil: sheetOf('kecil', {
    name: 'Tom & Jerry No. 112',
    w: 20,
    h: 8,
    pt: 4.8,
    sheet: { w: 210, h: 164 },
    layout: { cols: 9, rows: 16, marginLeft: 6, marginTop: 4, gapX: 2, gapY: 2, shiftX: 0, shiftY: 0 },
  }),
  besar: sheetOf('besar', {
    name: 'Tom & Jerry No. 109',
    w: 38,
    h: 13,
    pt: 9.2,
    sheet: { w: 210, h: 165 },
    layout: { cols: 5, rows: 11, marginLeft: 3.3, marginTop: 4.9, gapX: 3.2, gapY: 1.2, shiftX: 0, shiftY: 0 },
  }),
}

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
