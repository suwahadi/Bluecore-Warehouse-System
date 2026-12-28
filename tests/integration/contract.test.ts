import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET as exportRoute } from '@/app/api/v1/audit-events/export/route'
import { POST as poExportRoute } from '@/app/api/v1/purchase-orders/export/route'
import { POST as applyImportRoute } from '@/app/api/v1/data-sources/[source]/imports/[id]/apply/route'
import { POST as importRoute } from '@/app/api/v1/data-sources/[source]/imports/route'
import { GET as restorePreviewRoute, POST as restoreRoute } from '@/app/api/v1/data-sources/[source]/versions/[n]/restore/route'
import { GET as versionRowsRoute } from '@/app/api/v1/data-sources/[source]/versions/[n]/route'
import { GET as versionsRoute } from '@/app/api/v1/data-sources/[source]/versions/route'
import { GET as sourceHistoryRoute } from '@/app/api/v1/data-sources/history/route'
import { GET as dataSourcesRoute } from '@/app/api/v1/data-sources/route'
import { GET as productCodesRoute } from '@/app/api/v1/product-codes/route'
import { PUT as lotsRoute } from '@/app/api/v1/purchase-orders/[id]/lots/route'
import { POST as batchLabelsRoute } from '@/app/api/v1/purchase-orders/[id]/batch-labels/route'
import { POST as reprintRequestRoute } from '@/app/api/v1/purchase-orders/[id]/reprint-requests/route'
import { GET as reprintListRoute } from '@/app/api/v1/reprint-requests/route'
import { POST as reprintDecisionRoute } from '@/app/api/v1/reprint-requests/[id]/decision/route'
import { POST as reprintProgressRoute } from '@/app/api/v1/reprint-requests/[id]/progress/route'
import { POST as printRoute } from '@/app/api/v1/purchase-orders/[id]/prints/route'
import { DELETE as poDeleteRoute, GET as poDetailRoute, PATCH as poPatchRoute } from '@/app/api/v1/purchase-orders/[id]/route'
import { POST as poRejectRoute } from '@/app/api/v1/purchase-orders/[id]/reject/route'
import { GET as storedPoRoute } from '@/app/api/v1/stored-purchase-orders/[id]/route'
import { storedPurchaseOrders } from '@/server/services/stored-po-service'
import { POST as poCheckRoute } from '@/app/api/v1/purchase-orders/check/route'
import { GET as poListRoute, POST as poCreateRoute } from '@/app/api/v1/purchase-orders/route'
import { GET as auditRoute } from '@/app/api/v1/audit-events/route'
import { POST as announcementCreateRoute } from '@/app/api/v1/announcements/route'
import { DELETE as announcementDeleteRoute } from '@/app/api/v1/announcements/[id]/route'
import { POST as packingCancelRoute } from '@/app/api/v1/packing/cartons/[id]/cancel/route'
import { POST as packingCloseRoute } from '@/app/api/v1/packing/cartons/[id]/close/route'
import { POST as unpackRoute } from '@/app/api/v1/packing/cartons/[id]/unpack/route'
import { GET as senderRoute, PUT as senderUpdateRoute } from '@/app/api/v1/producers/[id]/shipping-contact/route'
import { GET as recipientRoute, PUT as recipientUpdateRoute } from '@/app/api/v1/shipping/recipient/route'
import { GET as monitorRoute } from '@/app/api/v1/monitor/route'
import { GET as shipmentsRoute, POST as shipmentPrintRoute } from '@/app/api/v1/shipments/route'
import { GET as shipmentDetailRoute } from '@/app/api/v1/shipments/[id]/route'
import { POST as deliverRoute } from '@/app/api/v1/shipments/[id]/deliver/route'
import { GET as shipmentFileRoute } from '@/app/api/v1/shipments/[id]/files/[fileId]/route'
import { POST as shipmentCancelRoute } from '@/app/api/v1/shipments/[id]/cancel/route'
import { POST as shipmentReprintRequestRoute } from '@/app/api/v1/shipments/[id]/reprints/route'
import { POST as shipmentReprintRoute } from '@/app/api/v1/shipments/[id]/reprint/route'
import { deliverForm, PDF_BYTES } from '../support/shipping'
import { POST as retargetRoute } from '@/app/api/v1/packing/cartons/[id]/retarget/route'
import { POST as packingHeartbeatRoute } from '@/app/api/v1/packing/cartons/[id]/heartbeat/route'
import { POST as packingHoldRoute } from '@/app/api/v1/packing/cartons/[id]/holds/route'
import { POST as packingOpenRoute } from '@/app/api/v1/packing/open/route'
import { GET as packingStationRoute } from '@/app/api/v1/packing/station/route'
import { POST as loginRoute } from '@/app/api/v1/auth/login/route'
import { POST as logoutRoute } from '@/app/api/v1/auth/logout/route'
import { GET as meRoute } from '@/app/api/v1/auth/me/route'
import { PUT as passwordRoute } from '@/app/api/v1/auth/password/route'
import { POST as stepUpRoute } from '@/app/api/v1/auth/step-up/route'
import { GET as healthRoute } from '@/app/api/v1/health/route'
import { PATCH as patchProducerRoute } from '@/app/api/v1/producers/[id]/route'
import { GET as producersRoute, POST as createProducerRoute } from '@/app/api/v1/producers/route'
import { GET as rolesRoute } from '@/app/api/v1/roles/route'
import { DELETE as revokeSessionRoute } from '@/app/api/v1/sessions/[id]/route'
import { PATCH as patchStationRoute } from '@/app/api/v1/stations/[id]/route'
import { GET as stationsRoute, POST as createStationRoute } from '@/app/api/v1/stations/route'
import { POST as activateRoute } from '@/app/api/v1/users/[id]/activate/route'
import { POST as deactivateRoute } from '@/app/api/v1/users/[id]/deactivate/route'
import { POST as resetPasswordRoute } from '@/app/api/v1/users/[id]/password/route'
import { POST as roleRoute } from '@/app/api/v1/users/[id]/role/route'
import { GET as userRoute, PATCH as patchUserRoute } from '@/app/api/v1/users/[id]/route'
import { GET as userSessionsRoute } from '@/app/api/v1/users/[id]/sessions/route'
import { GET as listUsersRoute, POST as createUserRoute } from '@/app/api/v1/users/route'
import { errorResponse } from '@/server/api-responses'
import type { RouteHandler } from '@/server/http'
import { eq } from 'drizzle-orm'
import { defaultUntil } from '@/domain/announcements'
import { db } from '@/server/db/client'
import { cartons, producers } from '@/server/db/schema'
import { contextOf, recordingFor } from '../support/packing'
import { eanFile, kartonFile, kodeFile, masterPoFile } from '../support/source-files'
import { call, createAccount, sessionTokenFrom, TEST_PASSWORD, useTestDatabase } from './harness'
import { login } from './flows'

useTestDatabase()

const covered = new Set<RouteHandler>()

const conforms = async (handler: RouteHandler, response: Response): Promise<any> => {
  covered.add(handler)
  const { success } = handler.doc
  assert.equal(response.status, success.status, `${handler.doc.summary}: ${await response.clone().text()}`)
  if (success.status === 204) return null
  if (success.contentType === 'text/csv') {
    assert.match(response.headers.get('content-type') ?? '', /^text\/csv/)
    return response.text()
  }
  if (success.contentType?.startsWith('application/vnd.')) {
    assert.equal(response.headers.get('content-type'), success.contentType)
    return response.arrayBuffer()
  }
  if (success.contentType === 'file') {
    assert.match(response.headers.get('content-type') ?? '', /^(application\/pdf|image\/jpeg|image\/png)$/)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    return response.arrayBuffer()
  }
  const data = await response.json()
  const parsed = success.schema!.safeParse(data)
  assert.ok(parsed.success, `${handler.doc.summary}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues.slice(0, 3))}`)
  return data
}

test('respons setiap endpoint sesuai skema di kontrak OpenAPI', async () => {
  await conforms(healthRoute, await call(healthRoute))

  const superadmin = await createAccount('superadmin', 'Superadmin Kontrak')
  const signIn = await call(loginRoute, { method: 'POST', body: { username: superadmin.username, password: TEST_PASSWORD } })
  const cookie = sessionTokenFrom(signIn)
  await conforms(loginRoute, signIn)
  await conforms(meRoute, await call(meRoute, { cookie }))
  await conforms(passwordRoute, await call(passwordRoute, { method: 'PUT', cookie, body: { currentPassword: TEST_PASSWORD, newPassword: 'kontrak-baru-1' } }))
  await conforms(stepUpRoute, await call(stepUpRoute, { method: 'POST', cookie, body: { password: 'kontrak-baru-1' } }))

  const producer = (await conforms(createProducerRoute, await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'cntg', name: 'Cantiga' } }))).producer
  await conforms(producersRoute, await call(producersRoute, { cookie }))
  await conforms(patchProducerRoute, await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: producer.id }, body: { version: 1, name: 'CV. Cantiga' } }))
  const announcement = (await conforms(announcementCreateRoute, await call(announcementCreateRoute, { method: 'POST', cookie, body: { text: 'Kardus XL datang Senin.\nCetak mulai Senin.', until: defaultUntil(new Date()), producerIds: [producer.id] } }))).announcement
  await conforms(announcementDeleteRoute, await call(announcementDeleteRoute, { method: 'DELETE', cookie, params: { id: announcement.id } }))

  const created = (await conforms(createUserRoute, await call(createUserRoute, { method: 'POST', cookie, body: { name: 'Admin Kontrak', username: 'admin.kontrak', password: 'sementara-123', role: 'admin', producerId: producer.id, email: 'admin@bluecore.example' } }))).user
  await conforms(listUsersRoute, await call(listUsersRoute, { cookie, query: { q: 'kontrak' } }))
  const admin = await createAccount('admin', 'Admin Stasiun', { producerId: producer.id })
  await conforms(patchUserRoute, await call(patchUserRoute, { method: 'PATCH', cookie, params: { id: created.id }, body: { version: 1, name: 'Admin Kontrak Satu' } }))
  await conforms(roleRoute, await call(roleRoute, { method: 'POST', cookie, params: { id: created.id }, body: { version: 2, role: 'superadmin', producerId: null, reason: 'Pindah ke Bluecore' } }))
  await conforms(deactivateRoute, await call(deactivateRoute, { method: 'POST', cookie, params: { id: created.id }, body: { version: 3, reason: 'Cuti' } }))
  await conforms(activateRoute, await call(activateRoute, { method: 'POST', cookie, params: { id: created.id }, body: { version: 4, reason: 'Kembali' } }))
  await conforms(resetPasswordRoute, await call(resetPasswordRoute, { method: 'POST', cookie, params: { id: created.id }, body: { password: 'sementara-456', reason: 'Lupa password' } }))

  const adminCookie = await login(admin.username)
  const station = (await conforms(createStationRoute, await call(createStationRoute, { method: 'POST', cookie: adminCookie, body: { name: 'Meja Depan' } }))).station
  await conforms(stationsRoute, await call(stationsRoute, { cookie: adminCookie }))
  await conforms(patchStationRoute, await call(patchStationRoute, { method: 'PATCH', cookie: adminCookie, params: { id: station.id }, body: { version: 1, name: 'Meja Packing Depan' } }))

  const sessions = await conforms(userSessionsRoute, await call(userSessionsRoute, { cookie, params: { id: admin.id } }))
  await conforms(revokeSessionRoute, await call(revokeSessionRoute, { method: 'DELETE', cookie, params: { id: sessions.items[0].id }, body: { reason: 'Uji cabut sesi' } }))
  await conforms(userRoute, await call(userRoute, { cookie, params: { id: created.id } }))
  await conforms(rolesRoute, await call(rolesRoute, { cookie }))

  await conforms(dataSourcesRoute, await call(dataSourcesRoute, { cookie }))
  const review = (await conforms(importRoute, await call(importRoute, { method: 'POST', cookie, params: { source: 'kode' }, upload: kodeFile() }))).review
  await conforms(applyImportRoute, await call(applyImportRoute, { method: 'POST', cookie, params: { source: 'kode', id: review.id }, body: { note: 'Uji kontrak' } }))
  const second = (await (await call(importRoute, { method: 'POST', cookie, params: { source: 'kode' }, upload: kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm') })).json()).review
  assert.equal((await call(applyImportRoute, { method: 'POST', cookie, params: { source: 'kode', id: second.id }, body: {} })).status, 200)
  await conforms(versionsRoute, await call(versionsRoute, { cookie, params: { source: 'kode' } }))
  await conforms(versionRowsRoute, await call(versionRowsRoute, { cookie, params: { source: 'kode', n: '1' } }))
  await conforms(restorePreviewRoute, await call(restorePreviewRoute, { cookie, params: { source: 'kode', n: '1' } }))
  await conforms(restoreRoute, await call(restoreRoute, { method: 'POST', cookie, params: { source: 'kode', n: '1' }, body: { note: null } }))
  await conforms(sourceHistoryRoute, await call(sourceHistoryRoute, { cookie }))
  await conforms(productCodesRoute, await call(productCodesRoute, { cookie }))
  await db().update(producers).set({ manufacturerNo: 2 }).where(eq(producers.id, producer.id))
  for (const [source, file] of [['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) {
    const sourceReview = (await conforms(importRoute, await call(importRoute, { method: 'POST', cookie, params: { source }, upload: file }))).review
    await call(applyImportRoute, { method: 'POST', cookie, params: { source, id: sourceReview.id }, body: {} })
  }
  const purchaseOrders = await conforms(poListRoute, await call(poListRoute, { cookie }))
  const probiomax = purchaseOrders.items.find((item: { number: string }) => item.number === 'PO.001/CNTG/FLEXO/2026')
  await conforms(poDetailRoute, await call(poDetailRoute, { cookie, params: { id: probiomax.id } }))
  const newPo = { producerId: producer.id, number: 'PO.003/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-11-30', ean13: probiomax.ean13, qty: 30 }
  await conforms(poCheckRoute, await call(poCheckRoute, { method: 'POST', cookie, body: { ...newPo, editId: null } }))
  const createdPo = (await conforms(poCreateRoute, await call(poCreateRoute, { method: 'POST', cookie, body: newPo }))).purchaseOrder
  await conforms(poPatchRoute, await call(poPatchRoute, { method: 'PATCH', cookie, params: { id: createdPo.id }, body: { ...newPo, deadline: '2026-12-01', reason: 'Uji kontrak ubah', issue: 1 } }))
  await conforms(poRejectRoute, await call(poRejectRoute, { method: 'POST', cookie, params: { id: createdPo.id }, body: { issue: 1, reason: 'Uji kontrak reject', issued: '2026-11-18', deadline: '2026-12-01', product: { ean13: probiomax.ean13, qty: 45 } } }))
  const [rejectedIssue] = await storedPurchaseOrders(await contextOf(cookie))
  await conforms(storedPoRoute, await call(storedPoRoute, { cookie, params: { id: rejectedIssue!.id } }))
  await conforms(poDeleteRoute, await call(poDeleteRoute, { method: 'DELETE', cookie, params: { id: createdPo.id }, body: { reason: 'Uji kontrak hapus', issue: 2 } }))
  await conforms(restorePreviewRoute, await call(restorePreviewRoute, { cookie, params: { source: 'po', n: '2' } }))
  const producerAdmin = await login(admin.username)
  await conforms(lotsRoute, await call(lotsRoute, { method: 'PUT', cookie: producerAdmin, params: { id: probiomax.id }, body: { lots: [{ producedOn: '2026-11-17', seq: 1, from: 1 }] } }))
  await conforms(batchLabelsRoute, await call(batchLabelsRoute, { method: 'POST', cookie: producerAdmin, params: { id: probiomax.id }, body: { size: 'besar' } }))
  const printRun = await conforms(printRoute, await call(printRoute, { method: 'POST', cookie: producerAdmin, params: { id: probiomax.id }, body: { from: 1, to: 1 } }))
  const requested = (await conforms(reprintRequestRoute, await call(reprintRequestRoute, { method: 'POST', cookie: producerAdmin, params: { id: probiomax.id }, body: { kind: 'label', from: 1, to: 1, reason: 'Uji kontrak cetak ulang' } }))).purchaseOrder.reprints[0]
  await conforms(reprintListRoute, await call(reprintListRoute, { cookie }))
  await conforms(reprintDecisionRoute, await call(reprintDecisionRoute, { method: 'POST', cookie, params: { id: requested.id }, body: { version: requested.version, approve: true, note: '' } }))
  const reprinted = await conforms(printRoute, await call(printRoute, { method: 'POST', cookie: producerAdmin, params: { id: probiomax.id }, body: { requestId: requested.id } }))
  await conforms(reprintProgressRoute, await call(reprintProgressRoute, { method: 'POST', cookie: producerAdmin, params: { id: requested.id }, body: { version: reprinted.purchaseOrder.reprints[0]!.version, lastPrinted: 1 } }))
  const packer = await createAccount('staff', 'Staf Kontrak', { producerId: producer.id, stationId: station.id })
  const packerCookie = await login(packer.username)
  const opened = await conforms(packingOpenRoute, await call(packingOpenRoute, { method: 'POST', cookie: packerCookie, body: { text: printRun.stickers[0]!.barcode } }))
  await conforms(packingHeartbeatRoute, await call(packingHeartbeatRoute, { method: 'POST', cookie: packerCookie, params: { id: opened.carton.id }, body: { openId: opened.openId } }))
  await conforms(packingStationRoute, await call(packingStationRoute, { cookie: packerCookie }))
  await conforms(packingHoldRoute, await call(packingHoldRoute, { method: 'POST', cookie: packerCookie, params: { id: opened.carton.id }, body: { openId: opened.openId, qty: 1, reason: 'botol penyok' } }))
  await conforms(packingCancelRoute, await call(packingCancelRoute, { method: 'POST', cookie: packerCookie, params: { id: opened.carton.id }, body: { openId: opened.openId, scanned: 0, lack: false } }))
  const reopened = (await (await call(packingOpenRoute, { method: 'POST', cookie: packerCookie, body: { text: printRun.stickers[0]!.barcode } })).json()) as { openId: string; carton: { id: string; code: string; qty: number; number: string; index: number; ean13: string } }
  await conforms(retargetRoute, await call(retargetRoute, { method: 'POST', cookie: packerCookie, params: { id: reopened.carton.id }, body: { openId: reopened.openId, labelText: printRun.stickers[0]!.barcode } }))
  await conforms(packingCloseRoute, await call(packingCloseRoute, { method: 'POST', cookie: packerCookie, params: { id: reopened.carton.id }, body: { openId: reopened.openId, scanned: reopened.carton.qty, weightGrams: 12550, recording: recordingFor(reopened.carton, new Date()), labelText: printRun.stickers[0]!.barcode, weightConfirmation: null } }))
  assert.equal((await call(stepUpRoute, { method: 'POST', cookie: producerAdmin, body: { password: TEST_PASSWORD } })).status, 200)
  await conforms(unpackRoute, await call(unpackRoute, { method: 'POST', cookie: producerAdmin, params: { id: reopened.carton.id }, body: { reason: 'Uji kontrak pembatalan', packedAt: (await db().select({ closedAt: cartons.closedAt }).from(cartons).where(eq(cartons.id, reopened.carton.id)))[0]?.closedAt?.toISOString() ?? '' } }))
  const sender = (await conforms(senderRoute, await call(senderRoute, { cookie: producerAdmin, params: { id: producer.id } }))).sender
  await conforms(senderUpdateRoute, await call(senderUpdateRoute, { method: 'PUT', cookie: producerAdmin, params: { id: producer.id }, body: { version: sender.version, name: 'CV. Uji Kirim', address: 'Jl. Contoh No. 1, Bogor', phone: '0800-0000-0001', note: 'Uji kontrak' } }))
  await conforms(recipientUpdateRoute, await call(recipientUpdateRoute, { method: 'PUT', cookie, body: { version: 0, name: 'Gudang Uji', contact: 'Petugas Uji', address: 'Jl. Contoh No. 2, Tangerang', phone: '0800-0000-0002', note: 'Uji kontrak' } }))
  await conforms(recipientRoute, await call(recipientRoute, { cookie: producerAdmin }))
  const repacked = (await (await call(packingOpenRoute, { method: 'POST', cookie: packerCookie, body: { text: printRun.stickers[0]!.barcode } })).json()) as { openId: string; carton: { id: string; code: string; qty: number; number: string; index: number; ean13: string } }
  const repackClose = await call(packingCloseRoute, { method: 'POST', cookie: packerCookie, params: { id: repacked.carton.id }, body: { openId: repacked.openId, scanned: repacked.carton.qty, weightGrams: 12550, recording: recordingFor(repacked.carton, new Date(), { container: 'mp4' }), labelText: printRun.stickers[0]!.barcode, weightConfirmation: null } })
  assert.equal(repackClose.status, 200, await repackClose.clone().text())
  const printedShipment = (await conforms(shipmentPrintRoute, await call(shipmentPrintRoute, { method: 'POST', cookie: producerAdmin, body: { poIds: [probiomax.id], note: 'Uji kontrak' } }))).shipment
  await conforms(shipmentsRoute, await call(shipmentsRoute, { cookie }))
  await conforms(monitorRoute, await call(monitorRoute, { cookie: producerAdmin }))
  const shipmentView = (await conforms(shipmentDetailRoute, await call(shipmentDetailRoute, { cookie: producerAdmin, params: { id: printedShipment.id } }))).shipment as { number: string; version: number; pos: Array<{ cartons: Array<{ id: string }> }> }
  const deliveredShipment = (
    await conforms(
      deliverRoute,
      await call(deliverRoute, {
        method: 'POST',
        cookie: producerAdmin,
        params: { id: printedShipment.id },
        form: deliverForm({ number: shipmentView.number, version: shipmentView.version, cartonIds: shipmentView.pos.flatMap(po => po.cartons.map(carton => carton.id)), note: 'Uji kontrak', files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }),
      }),
    )
  ).shipment
  await conforms(shipmentFileRoute, await call(shipmentFileRoute, { cookie, params: { id: printedShipment.id, fileId: deliveredShipment.files[0]!.id } }))
  const sjRequest = (await conforms(shipmentReprintRequestRoute, await call(shipmentReprintRequestRoute, { method: 'POST', cookie: producerAdmin, params: { id: printedShipment.id }, body: { reason: 'Uji kontrak' } }))).request
  const sjDecision = await call(reprintDecisionRoute, { method: 'POST', cookie, params: { id: sjRequest.id }, body: { version: sjRequest.version, approve: true, note: '' } })
  assert.equal(sjDecision.status, 200, await sjDecision.clone().text())
  await conforms(shipmentReprintRoute, await call(shipmentReprintRoute, { method: 'POST', cookie: producerAdmin, params: { id: printedShipment.id }, body: { requestId: sjRequest.id } }))
  await conforms(shipmentCancelRoute, await call(shipmentCancelRoute, { method: 'POST', cookie: producerAdmin, params: { id: printedShipment.id }, body: { version: deliveredShipment.version, reason: 'Uji kontrak' } }))
  await conforms(auditRoute, await call(auditRoute, { cookie, query: { limit: '50' } }))
  await conforms(exportRoute, await call(exportRoute, { cookie }))
  await conforms(poExportRoute, await call(poExportRoute, { method: 'POST', cookie, body: { ids: null } }))
  await conforms(logoutRoute, await call(logoutRoute, { method: 'POST', cookie }))

  assert.equal(covered.size, 73)
})

test('respons galat selalu berbentuk Error di kontrak', async () => {
  const responses = [
    await call(meRoute),
    await call(loginRoute, { method: 'POST', origin: 'https://lain.example', body: { username: 'a', password: 'b' } }),
    await call(loginRoute, { method: 'POST', body: { username: 'tidak.ada', password: 'password-apa-saja' } }),
    await call(loginRoute, { method: 'POST', body: { username: 'a', password: 'b', role: 'superadmin' } }),
  ]
  for (const response of responses) {
    const parsed = errorResponse.safeParse(await response.json())
    assert.ok(parsed.success, JSON.stringify(parsed.error?.issues))
  }
})
