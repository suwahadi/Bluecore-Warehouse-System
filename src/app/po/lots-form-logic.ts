import type { Lot, LotInput } from '@/domain/po/lots'

export type FormBatch = { producedOn: string; seq: number; from: number; to: number }

export const initialBatch = (lots: Lot[] | null, total: number): FormBatch => {
  const lot = lots?.[0]
  return lot ? { producedOn: lot.producedOn, seq: lot.seq, from: 1, to: total } : { producedOn: '', seq: 1, from: 1, to: total }
}

export const toLotInputs = (batch: FormBatch): LotInput[] => [{ producedOn: batch.producedOn, seq: batch.seq, from: 1 }]
