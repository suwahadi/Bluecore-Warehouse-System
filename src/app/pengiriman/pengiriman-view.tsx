'use client'

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeading } from '@/components/workspace/page-heading'
import type { ReprintView } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'
import { recipientReady, senderReady, type ShipmentSheet } from '@/domain/shipping/sheet'
import { printedMessage, type ShipmentRow } from '@/domain/shipping/shipment'
import { apiSend, errorMessageOf, type ApiResult } from '@/lib/api-client'
import type { ShippingPageData } from '@/server/services/shipment-service'
import { CancelDialog } from './cancel-dialog'
import { ContactPanel } from './contact-panel'
import { HistoryPanel } from './history-panel'
import { PrintPanel, printRoundKey } from './print-panel'
import { SheetPrint } from './sheet-print'
import { ValidationPanel, type ValidationHandle } from './validation-panel'

type Flash = { tone: 'ok' | 'error'; text: string }

type PengirimanViewProps = { data: ShippingPageData; role: Role; username: string }

export function PengirimanView({ data, role, username }: PengirimanViewProps) {
  const router = useRouter()
  const [flash, setFlash] = useState<Flash | null>(null)
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState<ShipmentSheet | null>(null)
  const validation = useRef<ValidationHandle>(null)
  const [asking, setAsking] = useState<ShipmentRow | null>(null)
  const [cancelling, setCancelling] = useState<ShipmentRow | null>(null)

  const sessionLost = useCallback(() => router.replace('/login'), [router])
  const refresh = useCallback(() => router.refresh(), [router])

  const done = useCallback(
    (text: string) => {
      setFlash({ tone: 'ok', text })
      router.refresh()
    },
    [router],
  )

  const send = async (path: string, body: unknown): Promise<ApiResult | null> => {
    setBusy(true)
    setFlash(null)
    const result = await apiSend(path, 'POST', body)
    setBusy(false)
    if (result.status === 401) {
      sessionLost()
      return null
    }
    if (!result.ok) {
      setFlash({ tone: 'error', text: errorMessageOf(result) })
      return null
    }
    return result
  }

  const print = async (poIds: string[], note: string | null) => {
    const result = await send('/api/v1/shipments', { poIds, note })
    if (!result) return
    const printed: ShipmentSheet = result.data.sheet
    setFlash({ tone: 'ok', text: printedMessage(printed.number, printed.rows.length) })
    setSheet(printed)
  }

  const reprint = async (shipmentId: string, requestId: string) => {
    const result = await send(`/api/v1/shipments/${shipmentId}/reprint`, { requestId })
    if (!result) return
    const printed: ShipmentSheet = result.data.sheet
    setFlash({ tone: 'ok', text: `Surat jalan ${printed.number} dicetak ulang.` })
    setSheet(printed)
  }

  const askReprint = async (row: ShipmentRow, reason: string) => {
    const result = await send(`/api/v1/shipments/${row.id}/reprints`, { reason })
    if (!result) return
    setAsking(null)
    done('Permintaan cetak ulang surat jalan dikirim ke Superadmin.')
  }

  const validate = (id: string) => {
    const row = data.shipments.find(item => item.id === id)
    if (row) validation.current?.lookup(row.number)
    document.getElementById('validasi')?.scrollIntoView({ block: 'start' })
  }

  const printDone = useCallback(() => {
    setSheet(null)
    router.refresh()
  }, [router])

  return (
    <div className="sj-page-wrap">
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Pengiriman' }]}
        title="Pengiriman"
        description="Kiri: cetak surat jalan per batch. Kanan: upload surat jalan bertanda tangan, lalu Update menjadi Terkirim."
      />
      {flash && (
        <p role={flash.tone === 'error' ? 'alert' : 'status'} className={flash.tone === 'error' ? 'sa-error' : 'ds-saved'}>
          {flash.text}
        </p>
      )}
      <div className="sj-two">
        <PrintPanel
          key={printRoundKey(data.shipments)}
          role={role}
          ready={data.ready}
          senderReady={data.sender !== null && senderReady(data.sender.contact)}
          recipientReady={recipientReady(data.recipient.recipient)}
          busy={busy}
          onPrint={(poIds, note) => void print(poIds, note)}
        />
        <ValidationPanel
          ref={validation}
          role={role}
          rows={data.shipments}
          ownCode={data.sender?.producer.code ?? ''}
          lastDelivery={data.lastDelivery}
          onDelivered={done}
          onSessionLost={sessionLost}
          onStale={refresh}
        />
      </div>
      <HistoryPanel
        role={role}
        rows={data.shipments}
        requests={data.requests}
        busy={busy}
        asking={asking}
        onAskClose={() => setAsking(null)}
        onAskSubmit={(row, reason) => void askReprint(row, reason)}
        onValidate={validate}
        onReprint={row => row.reprint && void reprint(row.id, row.reprint.id)}
        onAskReprint={setAsking}
        onCancel={setCancelling}
        onPrintRequest={(item: ReprintView) => item.shipmentId && void reprint(item.shipmentId, item.id)}
        onDecided={() => router.refresh()}
        onSessionLost={sessionLost}
      />
      <ContactPanel role={role} username={username} sender={data.sender} recipient={data.recipient} producers={data.producers} onSaved={done} onSessionLost={sessionLost} />
      {cancelling && (
        <CancelDialog
          row={cancelling}
          username={username}
          onClose={() => setCancelling(null)}
          onDone={message => {
            setCancelling(null)
            done(message)
          }}
          onSessionLost={sessionLost}
        />
      )}
      <SheetPrint sheet={sheet} onDone={printDone} />
    </div>
  )
}
