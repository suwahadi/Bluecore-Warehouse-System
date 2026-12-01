'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Factory, MailPlus, Monitor, Plus, ShieldCheck, UserCheck, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeading } from '@/components/workspace/page-heading'
import { SummaryStrip, type SummaryItem } from '@/components/workspace/summary-strip'
import { useToast } from '@/components/workspace/toast'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import type { ProducerView } from '@/server/services/producer-service'
import type { StationView } from '@/server/services/station-service'
import type { UserSummary } from '@/server/services/user-service'
import { AccountDialog } from './account-dialog'
import { AccountsTab } from './accounts-tab'
import { ProducerDialog } from './producer-dialog'
import { ProducersTab } from './producers-tab'
import { RolesTab } from './roles-tab'
import { StationDialog } from './station-dialog'
import { StationsTab } from './stations-tab'

export type ManagementTab = 'users' | 'producers' | 'stations' | 'roles'

export type Actor = { userId: string; role: 'superadmin' | 'admin'; producerId: string | null; producerName: string | null }

type DialogState = { kind: 'account'; user: UserSummary | null } | { kind: 'producer'; producer: ProducerView | null } | { kind: 'station'; station: StationView } | null

type ManagementViewProps = { actor: Actor; users: UserSummary[]; producers: ProducerView[]; stations: StationView[]; initialTab: ManagementTab }

export function ManagementView({ actor, users, producers, stations, initialTab }: ManagementViewProps) {
  const superadmin = actor.role === 'superadmin'
  const [tab, setTab] = useState<ManagementTab>(initialTab)
  const router = useRouter()
  const notify = useToast()
  const [dialog, setDialog] = useState<DialogState>(null)
  const [stationError, setStationError] = useState('')
  const [creatingStation, setCreatingStation] = useState(false)
  const title = superadmin ? 'Produsen & Akun' : 'Akun & Stasiun'

  const summary: SummaryItem[] = [
    { icon: Users, tone: '', label: 'Total akun', value: users.length, note: superadmin ? 'semua produsen' : 'di produsen ini' },
    { icon: UserCheck, tone: 'mint', label: 'Akses aktif', value: users.filter(user => user.status === 'active').length, note: 'siap bekerja' },
    superadmin
      ? {
          icon: Monitor,
          tone: 'blue',
          label: 'Produsen aktif',
          value: producers.filter(producer => producer.status === 'active').length,
          note: `${producers.filter(producer => producer.status === 'active' && producer.activeAdmins > 0).length} sudah punya admin`,
        }
      : { icon: Monitor, tone: 'blue', label: 'Stasiun terdaftar', value: stations.length, note: `${stations.filter(station => station.status === 'active').length} aktif` },
    { icon: MailPlus, tone: 'amber', label: 'Menunggu aktivasi', value: users.filter(user => user.status === 'invited').length, note: 'belum diaktifkan' },
  ]

  const addStation = async () => {
    if (creatingStation) return
    setCreatingStation(true)
    setStationError('')
    const result = await apiSend('/api/v1/stations', 'POST', {})
    setCreatingStation(false)
    if (result.status === 401) {
      router.replace('/login')
      return
    }
    if (!result.ok) {
      setStationError(errorMessageOf(result))
      return
    }
    notify('Stasiun ditambahkan.')
    router.refresh()
    setDialog({ kind: 'station', station: result.data.station as StationView })
  }

  const action =
    tab === 'producers'
      ? { label: 'Tambah produsen', run: () => setDialog({ kind: 'producer', producer: null }) }
      : tab === 'stations'
        ? { label: 'Tambah stasiun', run: addStation }
        : { label: superadmin ? 'Tambah admin' : 'Tambah staf', run: () => setDialog({ kind: 'account', user: null }) }
  const closeDialog = () => setDialog(null)

  return (
    <>
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: title }]}
        title={title}
        description={superadmin ? 'Kelola akun superadmin dan admin tiap produsen. Akun staf dikelola admin produsennya.' : `Kelola akun staf dan stasiun ${actor.producerName ?? ''}. Akun admin dikelola Bluecore.`}
        actions={
          <Button onClick={action.run} disabled={tab === 'stations' && creatingStation}>
            <Plus size={16} />
            {action.label}
          </Button>
        }
      />
      <SummaryStrip items={summary} />
      <Tabs value={tab} onValueChange={value => setTab(value as ManagementTab)} className="op-management-tabs">
        <TabsList>
          <TabsTrigger value="users">
            <Users size={16} />
            Akun
          </TabsTrigger>
          {superadmin && (
            <TabsTrigger value="producers">
              <Factory size={16} />
              Produsen
            </TabsTrigger>
          )}
          {!superadmin && (
            <TabsTrigger value="stations">
              <Monitor size={16} />
              Stasiun packing
            </TabsTrigger>
          )}
          <TabsTrigger value="roles">
            <ShieldCheck size={16} />
            Peran &amp; akses
          </TabsTrigger>
        </TabsList>
        <TabsContent value="users">
          <AccountsTab actor={actor} users={users} producers={producers} onEdit={user => setDialog({ kind: 'account', user })} />
        </TabsContent>
        {superadmin && (
          <TabsContent value="producers">
            <ProducersTab producers={producers} onEdit={producer => setDialog({ kind: 'producer', producer })} />
          </TabsContent>
        )}
        {!superadmin && (
          <TabsContent value="stations">
            <StationsTab stations={stations} error={stationError} onConfigure={station => setDialog({ kind: 'station', station })} />
          </TabsContent>
        )}
        <TabsContent value="roles">
          <RolesTab />
        </TabsContent>
      </Tabs>
      {dialog?.kind === 'account' && <AccountDialog actor={actor} user={dialog.user} producers={producers} stations={stations} onClose={closeDialog} />}
      {dialog?.kind === 'producer' && <ProducerDialog producer={dialog.producer} onClose={closeDialog} />}
      {dialog?.kind === 'station' && <StationDialog station={dialog.station} onClose={closeDialog} />}
    </>
  )
}
