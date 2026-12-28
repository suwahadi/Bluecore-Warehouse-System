import { and, eq, gte, inArray, isNotNull } from 'drizzle-orm'
import { periodStart, teamReport, type ReportCarton, type ReportPeriod, type TeamReport } from '@/domain/report/team-report'
import { db } from '../db/client'
import { cartons, productionJobs, users } from '../db/schema'
import type { AuthContext } from '../sessions'
import { visibleJob } from './closure-service'
import { producerOf } from './overview-service'
import { jakartaToday } from './po-service'

export type TeamReportPage = { period: ReportPeriod; today: string; report: TeamReport }

const closedCartons = async (producerId: string, start: string | null) =>
  db()
    .select({
      packerId: users.id,
      packer: users.name,
      station: cartons.closedStation,
      closedAt: cartons.closedAt,
      scanned: cartons.scanned,
      weightGrams: cartons.weightGrams,
      recording: cartons.recording,
      weightCheck: cartons.weightCheck,
      wrongScans: cartons.wrongScans,
      typedInputs: cartons.typedInputs,
    })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .innerJoin(users, eq(users.id, cartons.closedBy))
    .where(
      and(
        eq(productionJobs.producerId, producerId),
        inArray(cartons.status, ['selesai', 'terkirim', 'ditarik']),
        visibleJob(),
        isNotNull(cartons.closedAt),
        start ? gte(cartons.closedAt, new Date(`${start}T00:00:00+07:00`)) : undefined,
      ),
    )

export const teamReportPage = async (ctx: AuthContext, period: ReportPeriod, now = new Date()): Promise<TeamReportPage> => {
  const producer = producerOf(ctx)
  const today = jakartaToday(now)
  const rows = await closedCartons(producer.id, periodStart(period, today))
  const report: ReportCarton[] = rows.flatMap(row =>
    row.closedAt
      ? [
          {
            packerId: row.packerId,
            packer: row.packer,
            station: row.station,
            day: jakartaToday(row.closedAt),
            pcs: row.scanned ?? 0,
            weightGrams: row.weightGrams ?? 0,
            durationMs: row.recording?.durationMs ?? null,
            weightCheck: row.weightCheck,
            wrongScans: row.wrongScans,
            typedInputs: row.typedInputs,
          },
        ]
      : [],
  )
  return { period, today, report: teamReport(report) }
}
