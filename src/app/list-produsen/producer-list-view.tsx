'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, Plus } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { PageHeading } from '@/components/workspace/page-heading'
import { useToast } from '@/components/workspace/toast'
import type { ProducerListPage, ProducerRow } from '@/server/services/producer-list-service'
import { ContactPanel } from '../pengiriman/contact-panel'
import { AddProducerForm } from './add-producer-form'
import { producerColumns, producerSearchText } from './producer-columns'
import { ProducerDialog } from './producer-dialog'
import { ProducerHistory } from './producer-history'

type ProducerListViewProps = { data: ProducerListPage; username: string }

export function ProducerListView({ data, username }: ProducerListViewProps) {
  const router = useRouter()
  const notify = useToast()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<ProducerRow | null>(null)
  const columns = useMemo(() => producerColumns(setEditing), [])
  const activeProducers = data.producers.filter(producer => producer.status === 'active').map(({ id, name }) => ({ id, name }))

  const saved = (message: string) => {
    notify(message)
    router.refresh()
  }

  return (
    <div className="producer-list">
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: 'List Produsen' }]}
        title="List Produsen"
        description="Kode PO dan PO tiap produsen."
        actions={
          adding ? undefined : (
            <button type="button" className="po-action is-primary" onClick={() => setAdding(true)}>
              <Plus size={17} aria-hidden="true" />
              Tambah produsen
            </button>
          )
        }
      />
      {adding && (
        <AddProducerForm
          username={username}
          suggested={data.suggestedManufacturerNo}
          manufacturers={data.manufacturers}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            saved('Produsen ditambahkan.')
          }}
        />
      )}
      <ContactPanel role="superadmin" username={username} sender={null} recipient={data.recipient} producers={activeProducers} onSaved={saved} onSessionLost={() => router.replace('/login')} />
      <DataSheet
        className="ds-table"
        title="Produsen"
        icon={Building2}
        unit="produsen"
        columns={columns}
        rows={data.producers}
        rowKey={row => row.id}
        searchPlaceholder="Cari nama atau kode produsen"
        searchText={producerSearchText}
        emptyText="Belum ada produsen"
        initialSort={{ key: 'name', direction: 'asc' }}
        widthKey="bluecore-producer-list-v1"
      />
      <ProducerHistory rows={data.history} />
      {editing && <ProducerDialog producer={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
