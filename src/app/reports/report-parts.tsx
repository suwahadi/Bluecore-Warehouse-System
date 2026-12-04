import { Download } from 'lucide-react'
import { durationLabel, periodOf, REPORT_PERIODS, type ReportPeriod, type TeamReport } from '@/domain/report/team-report'

const idNumber = (value: number): string => value.toLocaleString('id-ID')

export function ReportCards({ totals }: { totals: TeamReport['totals'] }) {
  const cards: Array<[string, string]> = [
    ['Kardus dipacking', idNumber(totals.cartons)],
    ['Pcs', idNumber(totals.pcs)],
    ['Rata-rata per kardus', durationLabel(totals.seconds)],
    ['Scan salah', totals.wrong === null ? '—' : idNumber(totals.wrong)],
  ]
  return (
    <dl className="ob-cards">
      {cards.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ReportActions({ period, canExport, onPeriod, onExport }: { period: ReportPeriod; canExport: boolean; onPeriod: (period: ReportPeriod) => void; onExport: () => void }) {
  return (
    <div className="ds-buttons">
      <label className="ob-period">
        <span className="sr-only">Periode</span>
        <select aria-label="Filter periode" value={period} onChange={event => onPeriod(periodOf(event.target.value))}>
          {REPORT_PERIODS.map(item => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={!canExport} onClick={onExport}>
        <Download size={17} aria-hidden="true" />
        Export CSV
      </button>
    </div>
  )
}
