import { toCsv } from '@/domain/csv'
import type { PackerRow, ReportPeriod } from './team-report'

const HEADERS = ['Packer', 'Stasiun', 'Kardus', 'Pcs', 'Berat kg', 'Detik per kardus', 'Scan salah', 'Ketik manual', 'Berat menyimpang', 'Berat ditulis manual']

export const teamCsv = (packers: readonly PackerRow[]): string =>
  toCsv(
    [
      HEADERS,
      ...packers.map(row => [
        row.packer,
        row.stations.join(', '),
        row.cartons,
        row.pcs,
        String(row.kg).replace('.', ','),
        row.seconds ?? '',
        row.wrong ?? '',
        row.typed ?? '',
        row.weightWarnings,
        row.manualWeights,
      ]),
    ],
    ';',
  )

export const teamCsvName = (period: ReportPeriod, today: string): string => `laporan-tim-${period}-${today}.csv`
