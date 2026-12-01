'use client'

import { useMemo, useState } from 'react'
import { Monitor, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState, StatusPill } from '@/components/workspace/badges'
import { SearchField } from '@/components/workspace/panel'
import type { StationView } from '@/server/services/station-service'

type StationsTabProps = { stations: StationView[]; error: string; onConfigure: (station: StationView) => void }

export function StationsTab({ stations, error, onConfigure }: StationsTabProps) {
  const [query, setQuery] = useState('')
  const visible = useMemo(() => stations.filter(station => `${station.code} ${station.name}`.toLowerCase().includes(query.toLowerCase())), [stations, query])

  return (
    <>
      <div className="op-station-toolbar">
        <SearchField label="Cari stasiun" placeholder="Cari stasiun atau packer..." value={query} onChange={setQuery} />
      </div>
      {error && (
        <p role="alert" className="op-error-text">
          {error}
        </p>
      )}
      {visible.length === 0 ? (
        <section className="op-panel">
          <EmptyState icon={Monitor} title={stations.length ? 'Stasiun tidak ditemukan' : 'Belum ada stasiun'} hint={stations.length ? 'Ubah pencarian.' : 'Tambah stasiun dari tombol di atas.'} />
        </section>
      ) : (
        <div className="op-station-cards">
          {visible.map(station => (
            <section className="op-panel op-station-card" key={station.id}>
              <div className="op-station-card-top">
                <span className="op-station-symbol">
                  <Monitor size={23} />
                </span>
                <StatusPill tone={station.status === 'active' ? 'green' : 'neutral'}>{station.status === 'active' ? 'Aktif' : 'Nonaktif'}</StatusPill>
              </div>
              <h2>{station.name}</h2>
              <p>{station.code} · Stasiun produsen</p>
              <div className="op-station-card-actions">
                <Button variant="outline" onClick={() => onConfigure(station)}>
                  <Pencil size={14} />
                  Konfigurasi
                </Button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
