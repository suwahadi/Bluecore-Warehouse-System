import type { SheetColumn } from '@/components/workspace/data-sheet'
import { deadlineLabel } from '@/domain/po/overview'
import { durationLabel, kgLabel, stationsLabel, type DayRow, type PackerRow } from '@/domain/report/team-report'

const idNumber = (value: number): string => value.toLocaleString('id-ID')

const recorded = (value: number | null): string => (value === null ? '—' : idNumber(value))

export const packerSearchText = (row: PackerRow): string => `${row.packer} ${row.stations.join(' ')} ${stationsLabel(row.stations)}`

const pill = (value: number, className: string) => (value > 0 ? <b className={className}>{idNumber(value)}</b> : '0')

export const PACKER_COLUMNS: SheetColumn<PackerRow>[] = [
  {
    key: 'packer',
    label: 'Packer',
    width: 168,
    sortValue: row => row.packer,
    cell: row => (
      <>
        <strong>{row.packer}</strong>
        <small>{stationsLabel(row.stations)}</small>
      </>
    ),
  },
  { key: 'cartons', label: 'Kardus', width: 96, numeric: true, sortValue: row => row.cartons, cell: row => idNumber(row.cartons) },
  { key: 'pcs', label: 'Pcs', width: 104, numeric: true, sortValue: row => row.pcs, cell: row => idNumber(row.pcs) },
  { key: 'kg', label: 'Berat (kg)', width: 130, numeric: true, sortValue: row => row.kg, cell: row => kgLabel(row.kg) },
  { key: 'seconds', label: 'Rata-rata per kardus', width: 168, numeric: true, sortValue: row => row.seconds ?? -1, cell: row => durationLabel(row.seconds) },
  { key: 'wrong', label: 'Scan salah', width: 112, numeric: true, sortValue: row => row.wrong ?? -1, cell: row => recorded(row.wrong) },
  { key: 'typed', label: 'Ketik manual', width: 128, numeric: true, sortValue: row => row.typed ?? -1, cell: row => recorded(row.typed) },
  { key: 'weightWarnings', label: 'Berat menyimpang', width: 150, numeric: true, sortValue: row => row.weightWarnings, cell: row => pill(row.weightWarnings, 'ob-weight-warn') },
  { key: 'manualWeights', label: 'Berat ditulis manual', width: 170, numeric: true, sortValue: row => row.manualWeights, cell: row => pill(row.manualWeights, 'ob-weight-manual') },
]

export const DAY_COLUMNS: SheetColumn<DayRow>[] = [
  { key: 'day', label: 'Tanggal', width: 200, sortValue: row => row.day, cell: row => <strong>{deadlineLabel(row.day)}</strong> },
  { key: 'dayCartons', label: 'Kardus dipacking', width: 208, numeric: true, sortValue: row => row.cartons, cell: row => idNumber(row.cartons) },
  { key: 'dayPcs', label: 'Pcs', width: 160, numeric: true, sortValue: row => row.pcs, cell: row => idNumber(row.pcs) },
]
