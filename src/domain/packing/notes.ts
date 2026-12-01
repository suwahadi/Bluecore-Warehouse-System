export type HoldNote = { bn: string; qty: number; reason: string; by: string }

export type LackNote = { index: number; qty: number; scanned: number; by: string }

export const packingNotes = (input: { holds: HoldNote[]; lacks: LackNote[] }): string[] => [
  ...input.holds.map(hold => `Hold barang ${hold.qty} pcs BN ${hold.bn}: ${hold.reason}. Dilaporkan ${hold.by}`),
  ...input.lacks.map(lack => `Kardus ${lack.index}: isi ${lack.qty}, discan ${lack.scanned} (kurang ${lack.qty - lack.scanned}), dilaporkan ${lack.by}`),
]

export const heldTotal = (input: { holds: HoldNote[] }): number => input.holds.reduce((sum, hold) => sum + hold.qty, 0)

export const holdProblem = (qty: number, reason: string, max: number): string | null => {
  if (!Number.isInteger(qty) || qty < 1) return 'Isi qty Hold, minimal 1 pcs.'
  if (qty > max) return `Qty Hold paling banyak ${max} pcs.`
  if (reason.trim().length < 3) return 'Isi alasan Hold.'
  return null
}
