'use client'

import { X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IssueTag } from '@/components/workspace/issue-tag'

const HINT = 'PO yang label batch-nya sudah dicetak tampil di sini. Cetak label batch bersifat opsional, tergantung vendor.'

export type RunningPo = { id: string; number: string; issue: number; producer: { name: string }; product: string; variant: string }

type RunningListProps = { items: RunningPo[]; superadmin: boolean; onOpen: (id: string) => void }

export function RunningList({ items, superadmin, onOpen }: RunningListProps) {
  return (
    <>
      <p>{HINT}</p>
      {items.length === 0 ? (
        <p className="ds-hint">Belum ada PO.</p>
      ) : (
        <div className="ds-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">No. PO</th>
                {superadmin && <th scope="col">Produsen</th>}
                <th scope="col">Produk</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id}>
                  <th scope="row">
                    <button type="button" className="po-open" onClick={() => onOpen(item.id)}>
                      {item.number}
                    </button>
                    <IssueTag issue={item.issue} />
                  </th>
                  {superadmin && <td>{item.producer.name}</td>}
                  <td>{`${item.product} ${item.variant}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function RunningDialog({ onClose, ...list }: RunningListProps & { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog running-dialog" showCloseButton={false} aria-describedby={undefined}>
        <DialogHeader className="ds-head">
          <DialogTitle>{`Sedang Diproduksi (${list.items.length})`}</DialogTitle>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} aria-hidden="true" />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <RunningList {...list} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
