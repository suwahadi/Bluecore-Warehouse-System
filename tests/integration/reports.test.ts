import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RequestMeta } from '@/server/audit'
import { unpackCarton } from '@/server/services/packing-service'
import { teamReportPage } from '@/server/services/report-service'
import { contextOf, PACKING_NOW, packingSetup, packOne, secondStaff } from '../support/packing'
import { confirmStepUp, signedIn } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000041', ip: '10.0.0.41', userAgent: 'integration-test' }

const REPORT_NOW = new Date('2026-11-19T03:00:00.000Z')

test('Laporan Tim memakai hari Jakarta: tutup 23.30 WIB masuk hari itu', async () => {
  const { admin, staff, cantigaId, printed } = await packingSetup()
  const budi = await secondStaff(cantigaId, 'Budi Dua', 'ST-02')
  await packOne(staff, printed[0]!, PACKING_NOW, { wrongScans: 2, typedInputs: 1 })
  await packOne(staff, printed[1]!, new Date('2026-11-18T16:30:00.000Z'))
  await packOne(budi, printed[2]!, new Date('2026-11-18T17:30:00.000Z'))
  const today = await teamReportPage(admin, 'today', REPORT_NOW)
  assert.deepEqual([today.period, today.today, today.report.packers.map(item => [item.packer, item.cartons])], ['today', '2026-11-19', [['Budi Dua', 1]]])
  const week = await teamReportPage(admin, 'week', REPORT_NOW)
  assert.deepEqual(
    week.report.days.map(item => [item.day, item.cartons]),
    [
      ['2026-11-19', 1],
      ['2026-11-18', 2],
    ],
  )
  assert.deepEqual(
    week.report.packers.map(item => [item.packer, item.stations, item.wrong, item.typed, item.seconds]),
    [
      ['Budi Dua', ['ST-02'], null, null, 90],
      ['Staf Satu', ['ST-01'], 2, 1, 90],
    ],
  )
  assert.deepEqual(week.report.totals, { cartons: 3, pcs: week.report.packers.reduce((total, item) => total + item.pcs, 0), seconds: 90, wrong: 2 })
})

test('Laporan Tim hanya untuk Admin produsen sendiri; kardus yang dibatalkan tidak ikut', async () => {
  const { staff, superadminCtx, adminCookie, printed } = await packingSetup()
  await packOne(staff, printed[0]!)
  const undone = await packOne(staff, printed[1]!)
  const otherId = await createProducer('TBBS', 'Tiga Berkah', 'active', { manufacturerNo: 4 })
  const other = await contextOf((await signedIn('admin', 'Admin Tiga Berkah', otherId)).cookie)
  assert.deepEqual((await teamReportPage(other, 'all', REPORT_NOW)).report.packers, [])
  await assert.rejects(teamReportPage(staff, 'all', REPORT_NOW), { code: 'FORBIDDEN' })
  await assert.rejects(teamReportPage(superadminCtx, 'all', REPORT_NOW), { code: 'FORBIDDEN' })
  await confirmStepUp(adminCookie)
  const admin = await contextOf(adminCookie)
  assert.equal((await teamReportPage(admin, 'all', REPORT_NOW)).report.totals.cartons, 2)
  await unpackCarton(admin, undone.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  const after = await teamReportPage(admin, 'all', REPORT_NOW)
  assert.deepEqual([after.report.totals.cartons, after.report.packers.map(item => item.cartons)], [1, [1]])
})
