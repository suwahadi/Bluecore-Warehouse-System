'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DashboardData } from '@/domain/po/overview'
import { PoDetailDialog } from './po/po-detail-dialog'
import { DashboardTiles, DeadlinePanel, PackingNotes, ProducingPanel, ShipLinks } from './admin-dashboard-parts'
import { WorkFlow } from './work-flow'

const FLASH_MS = 2500

const scrollToPanel = (id: string): void => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

export function AdminDashboard({ data, username, tomJerry }: { data: DashboardData; username: string; tomJerry: boolean }) {
  const router = useRouter()
  const [openId, setOpenId] = useState('')
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(false), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])

  const showDeadline = (): void => {
    scrollToPanel('ob-deadline')
    setFlash(false)
    requestAnimationFrame(() => setFlash(true))
  }

  return (
    <div className="ob-home">
      <DashboardTiles data={data} onDeadline={showDeadline} onProducing={() => scrollToPanel('ob-running')} />
      <ShipLinks />
      <div className="ob-tables ob-r27-tables">
        <DeadlinePanel rows={data.deadlineRows} flash={flash} onOpen={setOpenId} />
        <ProducingPanel count={data.producing} rows={data.producingRows} onOpen={setOpenId} />
      </div>
      <PackingNotes notes={data.notes} onOpen={setOpenId} />
      <WorkFlow />
      {openId && (
        <PoDetailDialog
          key={openId}
          id={openId}
          role="admin"
          username={username}
          tomJerry={tomJerry}
          onClose={() => {
            setOpenId('')
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
