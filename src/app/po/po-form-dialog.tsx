'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { FilePlus2, Pencil, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cartonTotals } from '@/domain/po/cartons'
import type { PoInput } from '@/domain/po/order-form'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import type { PoDetail, PoFormOptions, PoListItem } from '@/server/services/po-service'
import { ConfirmForm } from '../data/import-review'
import { digitsOnly } from './po-form-logic'

type PoFormDialogProps = { options: PoFormOptions; edit: PoDetail | null; onClose: () => void; onSaved: (item: PoListItem) => void }

type Check = { problems: string[]; warnings: string[]; rows: Array<[string, string]> }

const jakartaToday = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

const initialInput = (edit: PoDetail | null): PoInput =>
  edit
    ? {
        producerId: edit.producer.id,
        number: edit.number,
        issued: edit.issued,
        planned: edit.planned === edit.issued ? '' : edit.planned,
        deadline: edit.deadline,
        ean13: edit.ean13 ?? '',
        qty: edit.qty,
      }
    : { producerId: '', number: '', issued: jakartaToday(), planned: '', deadline: '', ean13: '', qty: 0 }

export function PoFormDialog({ options, edit, onClose, onSaved }: PoFormDialogProps) {
  const router = useRouter()
  const [input, setInput] = useState<PoInput>(() => initialInput(edit))
  const [check, setCheck] = useState<Check | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const printed = edit?.lockState === 'printed'
  const prepared = edit?.lockState === 'prepared'
  const producer = options.producers.find(item => item.id === input.producerId)
  const product = options.products.find(item => item.ean13 === input.ean13)
  const totals = product?.perBox && input.qty > 0 ? cartonTotals(input.qty, product.perBox) : null
  const update = (change: Partial<PoInput>) => setInput(current => ({ ...current, ...change }))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    const result = await apiSend('/api/v1/purchase-orders/check', 'POST', { ...input, editId: edit?.id ?? null })
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    setCheck(result.data)
    setReviewing(result.data.problems.length === 0)
  }

  const save = async (note: string) => {
    setBusy(true)
    setError('')
    const result = edit
      ? await confirmAndSave(apiSend, password, `/api/v1/purchase-orders/${edit.id}`, { ...input, reason: note.trim() }, 'PATCH')
      : await confirmAndSave(apiSend, password, '/api/v1/purchase-orders', { ...input, note: note.trim() || null })
    setBusy(false)
    if (result.kind === 'session-lost') return router.replace('/login')
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onSaved(result.data.purchaseOrder)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog ob-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>{edit ? `Ubah ${edit.number}` : 'Buat PO'}</DialogTitle>
          <DialogDescription>{edit ? 'Perubahan menjadi versi baru Master PO. Alasan dan password wajib.' : 'PO baru menjadi versi baru Master PO. Tanpa harga; harga tetap di Master PO Bluecore.'}</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          {reviewing && check ? (
            <ConfirmForm
              title={edit ? `Periksa perubahan ${input.number}` : `Periksa PO baru ${input.number}`}
              facts={check.rows}
              problems={[]}
              warnings={check.warnings}
              busy={busy}
              error={error}
              password={password}
              onPassword={setPassword}
              onCancel={() => setReviewing(false)}
              onSave={save}
              noteLabel={edit ? 'Alasan (wajib)' : 'Catatan (opsional)'}
              noteRequired={edit !== null}
            />
          ) : (
            <form className="ob-lots po-create" onSubmit={submit} noValidate>
              {printed && <p className="ob-notice po-create-wide">Label kardus PO ini sudah dicetak. Hanya deadline kirim dan rencana terbit yang bisa diubah.</p>}
              {prepared && (
                <p className="ob-notice po-create-wide">Admin produsen sudah mengisi tanggal produksi. Nomor PO terkunci; perubahan produk, qty, atau tanggal terbit membuat PO Perlu review sampai admin menyimpan ulang BN dan ED.</p>
              )}
              <label>
                Produsen
                <select
                  required
                  disabled={edit !== null}
                  value={input.producerId}
                  onChange={event => update({ producerId: event.target.value, number: options.suggestions[event.target.value] ?? '' })}
                >
                  <option value="">Pilih produsen</option>
                  {options.producers.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.code})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nomor PO
                <input
                  required
                  disabled={printed || prepared}
                  value={input.number}
                  onChange={event => update({ number: event.target.value })}
                  placeholder="PO.0053/CNTG/FLEXO/2026"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label>
                Tanggal terbit
                <input type="date" required disabled={printed} value={input.issued} onChange={event => update({ issued: event.target.value })} />
              </label>
              <label>
                Rencana terbit (opsional)
                <input type="date" value={input.planned} onChange={event => update({ planned: event.target.value })} />
              </label>
              <label>
                Deadline kirim
                <input type="date" required min={input.issued || undefined} value={input.deadline} onChange={event => update({ deadline: event.target.value })} />
              </label>
              <label className="po-create-wide">
                Produk
                <select required disabled={printed} value={input.ean13} onChange={event => update({ ean13: event.target.value })}>
                  <option value="">Pilih produk</option>
                  {options.products.map(item => (
                    <option key={item.ean13} value={item.ean13} disabled={item.disabledReason !== null}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Qty (pcs)
                <input
                  required
                  disabled={printed}
                  inputMode="numeric"
                  value={input.qty || ''}
                  onChange={event => update({ qty: Number(digitsOnly(event.target.value) || 0) })}
                  placeholder="0"
                  autoComplete="off"
                />
              </label>
              <dl className="obk-facts po-create-wide">
                <div>
                  <dt>Kode produk</dt>
                  <dd>{product?.code ?? '—'}</dd>
                </div>
                <div>
                  <dt>EAN-13</dt>
                  <dd>{product?.ean13 ?? '—'}</dd>
                </div>
                <div>
                  <dt>Isi per kardus (03B)</dt>
                  <dd>{product?.perBox ? `${product.perBox} · ${product.box}` : '—'}</dd>
                </div>
                <div>
                  <dt>Total kardus</dt>
                  <dd>{totals ? `${totals.total.toLocaleString('id-ID')}${totals.rest ? ` (1 berisi ${totals.rest})` : ''}` : '—'}</dd>
                </div>
              </dl>
              {check && check.problems.length > 0 && (
                <div role="alert" className="sa-error po-create-wide">
                  <strong>Belum bisa disimpan.</strong>
                  <ul>
                    {check.problems.map(problem => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </div>
              )}
              {error && (
                <p role="alert" className="op-error-text po-create-wide">
                  {error}
                </p>
              )}
              <div className="ds-buttons po-create-wide">
                <button type="button" onClick={onClose}>
                  Batal
                </button>
                <button type="submit" className="is-primary" disabled={busy}>
                  {edit ? <Pencil size={17} aria-hidden="true" /> : <FilePlus2 size={17} aria-hidden="true" />}
                  {edit ? 'Periksa perubahan' : 'Periksa PO'}
                </button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
