export type CartonStatusKey = 'siap' | 'packing' | 'selesai' | 'terkirim' | 'ditarik'

export type NextCandidate = { id: string; index: number; status: CartonStatusKey; packingBy: string | null; qty: number; perBox: number; printed: boolean }

export type NextProblem = 'done' | 'busy' | 'unprinted'

const finished = (status: CartonStatusKey): boolean => status === 'selesai' || status === 'terkirim'

export const pickNextCarton = (cartons: readonly NextCandidate[], actorId: string): { id: string } | { problem: NextProblem } => {
  const printed = cartons.filter(carton => carton.printed).sort((a, b) => a.index - b.index)
  const ready = printed.filter(carton => carton.status === 'siap')
  const pick = printed.find(carton => carton.status === 'packing' && carton.packingBy === actorId) ?? ready.find(carton => carton.qty === carton.perBox) ?? ready[0]
  if (pick) return { id: pick.id }
  if (cartons.every(carton => finished(carton.status))) return { problem: 'done' }
  return { problem: cartons.some(carton => carton.status === 'packing') ? 'busy' : 'unprinted' }
}

export const nextCartonMessage = (problem: NextProblem, number: string, done: number, total: number): string => {
  if (problem === 'done') return `Semua kardus ${number} sudah selesai dipacking.`
  if (problem === 'busy') return `Kardus ${number} berikutnya sedang dikerjakan staf lain atau belum ada label tercetak. Lapor admin.`
  return `Label kardus ${number} berikutnya belum dicetak admin (${done} dari ${total} kardus selesai).`
}

export const retargetProblem = (cartons: readonly NextCandidate[], openIndex: number, targetIndex: number, scanned: number): string | null => {
  if (targetIndex === openIndex) return null
  const target = cartons.find(carton => carton.index === targetIndex)
  if (!target || target.status !== 'siap' || !target.printed) return 'Kardus ini sudah selesai dipacking atau sedang dikerjakan. Ambil stiker kardus lain.'
  const fullStillOpen = cartons.some(carton => carton.index !== openIndex && carton.qty === carton.perBox && !finished(carton.status))
  if (target.qty < target.perBox && fullStillOpen) return `Kardus ini (isi ${target.qty} pcs) dikerjakan terakhir. Pakai stiker kardus isi penuh.`
  if (target.qty === scanned) return null
  return target.qty === target.perBox
    ? `Kardus ini isi penuh (${target.perBox} pcs), sedangkan isi kardus yang ditutup ${scanned} pcs. Pakai stiker kardus terakhir (isi ${scanned} pcs).`
    : `Isi kardus ini ${target.qty} pcs, berbeda dengan isi yang discan (${scanned} pcs). Pakai stiker kardus lain.`
}
