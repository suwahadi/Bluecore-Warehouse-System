'use client'

import { useMemo, useState } from 'react'
import { Factory, Pencil, ShieldCheck } from 'lucide-react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, StatusPill } from '@/components/workspace/badges'
import { Panel, SearchField } from '@/components/workspace/panel'
import type { ProducerView } from '@/server/services/producer-service'

type ProducersTabProps = { producers: ProducerView[]; onEdit: (producer: ProducerView) => void }

export function ProducersTab({ producers, onEdit }: ProducersTabProps) {
  const [query, setQuery] = useState('')
  const visible = useMemo(() => producers.filter(producer => `${producer.name} ${producer.code}`.toLowerCase().includes(query.toLowerCase())), [producers, query])

  return (
    <Panel
      title="Produsen"
      description="Admin dan staf hanya bisa masuk bila produsennya aktif."
      tools={<SearchField label="Cari produsen" placeholder="Cari nama atau kode..." value={query} onChange={setQuery} />}
      footer={
        <div className="op-table-footer">
          <span>{visible.length} produsen</span>
          <span>
            <ShieldCheck size={14} />
            Dikelola Superadmin
          </span>
        </div>
      }
    >
      <Table className="op-data-table">
        <TableHeader>
          <TableRow>
            <TableHead>Produsen</TableHead>
            <TableHead>Admin aktif</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="op-right">Tindakan</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map(producer => (
            <TableRow key={producer.id}>
              <TableCell>
                <div className="op-user-cell">
                  <div className="avatar mint">
                    <Factory size={16} />
                  </div>
                  <span>
                    <strong>{producer.name}</strong>
                    <small className="op-keycode">Key code {producer.code}{producer.manufacturerNo !== null && ` · M${producer.manufacturerNo}`}</small>
                  </span>
                </div>
              </TableCell>
              <TableCell>{producer.activeAdmins === 0 ? 'Belum ada admin' : `${producer.activeAdmins} admin`}</TableCell>
              <TableCell>
                <StatusPill tone={producer.status === 'active' ? 'green' : 'neutral'}>{producer.status === 'active' ? 'Aktif' : 'Nonaktif'}</StatusPill>
              </TableCell>
              <TableCell>
                <div className="op-row-actions">
                  <button type="button" aria-label={`Edit ${producer.name}`} onClick={() => onEdit(producer)}>
                    <Pencil size={16} />
                  </button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={4}>
                <EmptyState icon={Factory} title="Produsen tidak ditemukan" hint={producers.length ? 'Ubah pencarian.' : 'Tambah produsen pertama dari tombol di atas.'} />
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Panel>
  )
}
