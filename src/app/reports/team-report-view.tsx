'use client'

import { useRouter } from 'next/navigation'
import { CalendarDays, Users } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { PageHeading } from '@/components/workspace/page-heading'
import { teamCsv, teamCsvName } from '@/domain/report/team-csv'
import type { ReportPeriod } from '@/domain/report/team-report'
import type { TeamReportPage } from '@/server/services/report-service'
import { DAY_COLUMNS, PACKER_COLUMNS } from './report-columns'
import { ReportActions, ReportCards } from './report-parts'

const EMPTY = 'Belum ada kardus yang dipacking di periode ini'

const download = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function TeamReportView({ data }: { data: TeamReportPage }) {
  const router = useRouter()
  const { period, today, report } = data
  const choose = (next: ReportPeriod): void => router.push(`/reports?periode=${next}`)
  return (
    <>
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Laporan Tim' }]}
        title="Laporan Tim"
        description="Kardus yang dipacking tim, tanpa peringkat packer. Durasi dan scan salah diambil dari rekaman."
        actions={<ReportActions period={period} canExport={report.packers.length > 0} onPeriod={choose} onExport={() => download(teamCsvName(period, today), teamCsv(report.packers))} />}
      />
      <ReportCards totals={report.totals} />
      <DataSheet
        title="Per packer"
        icon={Users}
        unit="packer"
        columns={PACKER_COLUMNS}
        rows={report.packers}
        rowKey={row => row.id}
        searchPlaceholder="Masukkan atau scan nama packer"
        searchText={row => `${row.packer} ${row.stations.join(' ')}`}
        emptyText={EMPTY}
        className="ds-table ob-report"
        widthKey="bluecore-outbound-packer-cols-v1"
      />
      <DataSheet title="Per hari" icon={CalendarDays} unit="hari" columns={DAY_COLUMNS} rows={report.days} rowKey={row => row.day} emptyText={EMPTY} initialSort={{ key: 'day', direction: 'desc' }} className="ds-table ob-report" widthKey="bluecore-outbound-day-cols-v1" />
    </>
  )
}
