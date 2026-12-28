import { and, asc, desc, eq, inArray, isNull, max, sql, type SQL } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { cartonTotals, pcsInCarton } from '@/domain/po/cartons'
import type { JobSnapshot } from '@/domain/po/status'
import { batchLabel, NO_BATCH_LABEL, shipmentNumber, shipmentPeriod } from '@/domain/shipping/numbering'
import { cartonRanges, recipientReady, senderName, senderReady, type SenderContact, type ShipmentSheet, type SheetRow } from '@/domain/shipping/sheet'
import type { ReprintView } from '@/domain/po/reprint'
import { shownCartonState, type ShipmentDetail, type ShipmentFile, type ShipmentRow } from '@/domain/shipping/shipment'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { cartons, producers, productionJobs, purchaseOrders, reprintRequests, shipmentCartons, shipmentFiles, shipments, users } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { shipmentReprints } from './reprint-service'
import { readRecipient, senderContact, shippingRecipient, type RecipientView, type SenderView } from './shipping-contact-service'
import { lockShipmentScope } from './shipment-locks'

export type ReadyView = { count: number; batches: Array<{ key: string; label: string; pos: Array<{ id: string; number: string; issue: number; product: string; variant: string; cartons: number }> }> }

export const SHIPMENT_MISSING = 'Surat jalan tidak tersedia atau sudah dibatalkan.'

const LIST_LIMIT = 200

type ShipmentRecord = typeof shipments.$inferSelect

const invalid = (message: string): AppError => new AppError('VALIDATION_FAILED', { message })

const byPoNumber = (a: string, b: string): number => a.localeCompare(b, 'id', { numeric: true })

const contactOf = (row: typeof producers.$inferSelect): SenderContact => ({ name: row.sjName, address: row.sjAddress, phone: row.sjPhone })

const plannedPcs = (snapshot: JobSnapshot, index: number): number => (snapshot.perBox ? pcsInCarton(snapshot.qty, snapshot.perBox, index) : 0)

const jobCartonTotal = (snapshot: JobSnapshot, indexes: readonly number[]): number => (snapshot.perBox ? cartonTotals(snapshot.qty, snapshot.perBox).total : Math.max(0, ...indexes))

const producerScope = (ctx: AuthContext): string | null => (ctx.role === 'superadmin' ? null : (ctx.producer?.id ?? ''))

const shipmentScope = (ctx: AuthContext): SQL | undefined => {
  const producerId = producerScope(ctx)
  return producerId === null ? undefined : eq(shipments.producerId, producerId)
}

const filesOf = (record: ShipmentRecord, rows: Array<typeof shipmentFiles.$inferSelect>): ShipmentFile[] =>
  rows.map(file => ({ id: file.id, name: file.originalName, size: file.size, at: file.uploadedAt.toISOString(), current: record.status === 'terkirim' && file.validationNo === record.validationNo }))

const rowsOf = async (executor: Executor, records: ShipmentRecord[]): Promise<ShipmentRow[]> => {
  if (records.length === 0) return []
  const ids = records.map(record => record.id)
  const producerRows = await executor
    .select({ id: producers.id, code: producers.code, name: producers.name })
    .from(producers)
    .where(inArray(producers.id, [...new Set(records.map(record => record.producerId))]))
  const producerById = new Map(producerRows.map(row => [row.id, row]))
  const links = await executor
    .select({ shipmentId: shipmentCartons.shipmentId, state: shipmentCartons.state, carton: cartons.status })
    .from(shipmentCartons)
    .innerJoin(cartons, eq(cartons.id, shipmentCartons.cartonId))
    .where(inArray(shipmentCartons.shipmentId, ids))
  const linksByShipment = Map.groupBy(links, link => link.shipmentId)
  const filesByShipment = Map.groupBy(
    await executor.select().from(shipmentFiles).where(inArray(shipmentFiles.shipmentId, ids)).orderBy(asc(shipmentFiles.uploadedAt), asc(shipmentFiles.id)),
    file => file.shipmentId,
  )
  const reprints = await executor
    .select({ id: reprintRequests.id, shipmentId: reprintRequests.shipmentId, status: reprintRequests.status })
    .from(reprintRequests)
    .where(and(inArray(reprintRequests.shipmentId, ids), eq(reprintRequests.kind, 'sj'), inArray(reprintRequests.status, ['menunggu', 'disetujui'])))
    .orderBy(desc(reprintRequests.requestedAt), desc(reprintRequests.id))
  const userIds = [...new Set(records.flatMap(record => [record.printedBy, record.deliveredBy, record.cancelledBy].filter((id): id is string => id !== null)))]
  const names = new Map((await executor.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds))).map(user => [user.id, user.name]))
  const nameOf = (id: string | null): string => (id ? (names.get(id) ?? '') : '')
  return records.map(record => {
    const producer = producerById.get(record.producerId) ?? { id: record.producerId, code: '', name: '' }
    const states = (linksByShipment.get(record.id) ?? []).map(link => shownCartonState(record.status, link.state, link.carton))
    const reprint = reprints.find(row => row.shipmentId === record.id)
    return {
      id: record.id,
      number: record.number,
      producer,
      status: record.status,
      batch: record.batch,
      poNumbers: record.sheet.rows.map(row => row.poNumber),
      cartons: {
        printed: states.length,
        delivered: states.filter(state => state === 'diterima').length,
        open: states.filter(state => state === 'dicetak').length,
        withdrawn: states.filter(state => state === 'ditarik').length,
      },
      printed: { at: record.printedAt.toISOString(), by: nameOf(record.printedBy), note: record.note },
      delivered: record.deliveredAt ? { at: record.deliveredAt.toISOString(), by: nameOf(record.deliveredBy), note: record.deliveredNote } : null,
      cancelled: record.cancelledAt ? { at: record.cancelledAt.toISOString(), by: nameOf(record.cancelledBy), reason: record.cancelReason ?? '' } : null,
      files: filesOf(record, filesByShipment.get(record.id) ?? []),
      reprint: reprint && (reprint.status === 'menunggu' || reprint.status === 'disetujui') ? { id: reprint.id, status: reprint.status } : null,
      version: record.version,
    }
  })
}

export const shipmentRowOf = async (executor: Executor, id: string): Promise<ShipmentRow> => {
  const [record] = await executor.select().from(shipments).where(eq(shipments.id, id))
  if (!record) throw new AppError('NOT_FOUND', { message: SHIPMENT_MISSING })
  const [row] = await rowsOf(executor, [record])
  if (!row) throw new AppError('NOT_FOUND', { message: SHIPMENT_MISSING })
  return row
}

export const visibleShipment = async (executor: Executor, ctx: AuthContext, id: string): Promise<ShipmentRecord> => {
  const [record] = await executor.select().from(shipments).where(and(eq(shipments.id, id), shipmentScope(ctx)))
  if (!record) throw new AppError('NOT_FOUND', { message: SHIPMENT_MISSING })
  return record
}

const newestFirst = (): SQL[] => [desc(sql`coalesce(${shipments.deliveredAt}, ${shipments.printedAt})`), desc(shipments.printedAt), desc(shipments.seq)]

export const listShipments = async (ctx: AuthContext): Promise<ShipmentRow[]> => {
  const newest = await db()
    .select()
    .from(shipments)
    .where(shipmentScope(ctx))
    .orderBy(...newestFirst())
    .limit(LIST_LIMIT)
  const shown = new Set(newest.map(record => record.id))
  const olderOpen = (
    await db()
      .select()
      .from(shipments)
      .where(and(shipmentScope(ctx), eq(shipments.status, 'siap_jalan')))
      .orderBy(...newestFirst())
  ).filter(record => !shown.has(record.id))
  return rowsOf(db(), [...newest, ...olderOpen])
}

export const shipmentDetail = async (ctx: AuthContext, id: string): Promise<ShipmentDetail> => {
  const record = await visibleShipment(db(), ctx, id)
  const links = await db()
    .select({ cartonId: shipmentCartons.cartonId, jobId: shipmentCartons.jobId, index: shipmentCartons.cartonIndex, state: shipmentCartons.state, code: cartons.code, scanned: cartons.scanned, status: cartons.status })
    .from(shipmentCartons)
    .innerJoin(cartons, eq(cartons.id, shipmentCartons.cartonId))
    .where(eq(shipmentCartons.shipmentId, id))
  const jobIds = [...new Set(links.map(link => link.jobId))]
  const jobRows = jobIds.length > 0 ? await db().select({ id: productionJobs.id, snapshot: productionJobs.snapshot }).from(productionJobs).where(inArray(productionJobs.id, jobIds)) : []
  const files = await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, id)).orderBy(asc(shipmentFiles.uploadedAt), asc(shipmentFiles.id))
  const pos = jobRows
    .map(job => {
      const jobLinks = links.filter(link => link.jobId === job.id).sort((a, b) => a.index - b.index)
      return {
        number: job.snapshot.number,
        product: job.snapshot.product,
        variant: job.snapshot.variant,
        total: jobCartonTotal(
          job.snapshot,
          jobLinks.map(link => link.index),
        ),
        cartons: jobLinks.map(link => ({ id: link.cartonId, index: link.index, code: link.code, state: shownCartonState(record.status, link.state, link.status), pcs: link.scanned ?? plannedPcs(job.snapshot, link.index) })),
      }
    })
    .sort((a, b) => byPoNumber(a.number, b.number))
  return { id: record.id, number: record.number, batch: record.batch, status: record.status, version: record.version, files: filesOf(record, files), pos }
}

export const lastDelivery = async (ctx: AuthContext): Promise<{ at: string; by: string } | null> => {
  const [row] = await db()
    .select({ at: shipments.deliveredAt, by: users.name })
    .from(shipments)
    .innerJoin(users, eq(users.id, shipments.deliveredBy))
    .where(and(eq(shipments.status, 'terkirim'), shipmentScope(ctx)))
    .orderBy(desc(shipments.deliveredAt))
    .limit(1)
  return row?.at ? { at: row.at.toISOString(), by: row.by } : null
}

export const readyBatches = async (ctx: AuthContext): Promise<ReadyView> => {
  const producerId = producerScope(ctx)
  const waiting = await db()
    .select({ jobId: cartons.jobId, producerId: productionJobs.producerId, number: productionJobs.number, issue: productionJobs.issue, snapshot: productionJobs.snapshot })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(and(eq(cartons.status, 'selesai'), isNull(cartons.shipmentId), eq(productionJobs.active, true), producerId === null ? undefined : eq(productionJobs.producerId, producerId)))
  const orders = await db()
    .select({ id: purchaseOrders.id, producerId: purchaseOrders.producerId, number: purchaseOrders.number, issued: purchaseOrders.issued })
    .from(purchaseOrders)
    .where(producerId === null ? undefined : eq(purchaseOrders.producerId, producerId))
  const orderByKey = new Map(orders.map(order => [`${order.producerId}|${order.number}`, order]))
  const issuedDates = orders.map(order => order.issued)
  const pos = [...Map.groupBy(waiting, row => row.jobId).values()].flatMap(rows => {
    const first = rows[0]
    const order = first ? orderByKey.get(`${first.producerId}|${first.number}`) : undefined
    if (!first || !order) return []
    return [{ issued: order.issued, item: { id: order.id, number: first.snapshot.number, issue: first.issue, product: first.snapshot.product, variant: first.snapshot.variant, cartons: rows.length } }]
  })
  const batches = [...Map.groupBy(pos, entry => entry.issued).entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([key, entries]) => ({
      key,
      label: batchLabel(key, issuedDates) ?? NO_BATCH_LABEL,
      pos: entries.map(entry => entry.item).sort((a, b) => byPoNumber(a.number, b.number)),
    }))
  return { count: pos.length, batches }
}

export const printShipment = async (
  ctx: AuthContext,
  input: { poIds: string[]; note: string | null },
  meta: RequestMeta,
  now = new Date(),
): Promise<{ shipment: ShipmentRow; sheet: ShipmentSheet }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Surat jalan dicetak admin produsen.' })
  const producerId = ctx.producer.id
  const id = newId()
  const note = input.note?.trim() || null
  return db().transaction(async tx => {
    const [owner] = await tx.select().from(producers).where(eq(producers.id, producerId))
    if (!owner || !senderReady(contactOf(owner))) throw invalid('Lengkapi alamat produsen dulu.')
    const { recipient } = await readRecipient(tx)
    if (!recipient || !recipientReady(recipient)) throw invalid('Data penerima surat jalan belum diatur Superadmin.')
    const poIds = [...new Set(input.poIds)]
    const requested = poIds.length > 0 ? await tx.select({ producerId: purchaseOrders.producerId, number: purchaseOrders.number }).from(purchaseOrders).where(inArray(purchaseOrders.id, poIds)) : []
    if (requested.length === 0) throw invalid('Pilih PO yang siap kirim.')
    if (requested.some(order => order.producerId !== producerId)) throw invalid('Satu surat jalan untuk satu produsen.')
    const scope = await lockShipmentScope(tx, producerId, { numbers: requested.map(order => order.number) })
    if (new Set(scope.orders.map(order => order.issued)).size > 1) throw invalid('Pilih PO dari satu batch.')
    const ready = scope.cartons.filter(carton => carton.status === 'selesai' && carton.shipmentId === null)
    if (ready.length === 0) throw invalid('Kardus PO ini sudah ada di surat jalan yang dicetak. Cetak ulang diajukan ke Superadmin.')
    const [producer] = await tx.select().from(producers).where(eq(producers.id, producerId)).for('update')
    if (!producer || !senderReady(contactOf(producer))) throw invalid('Lengkapi alamat produsen dulu.')
    const period = shipmentPeriod(now)
    const [last] = await tx
      .select({ seq: max(shipments.seq) })
      .from(shipments)
      .where(and(eq(shipments.producerId, producerId), eq(shipments.period, period)))
      .for('update')
    const seq = (last?.seq ?? 0) + 1
    const number = shipmentNumber(producer.code, period, seq)
    const producerIssued = await tx.select({ issued: purchaseOrders.issued }).from(purchaseOrders).where(eq(purchaseOrders.producerId, producerId))
    const batch = batchLabel(
      scope.orders[0]?.issued ?? '',
      producerIssued.map(order => order.issued),
    )
    const readyByJob = Map.groupBy(ready, carton => carton.jobId)
    const rows: SheetRow[] = scope.jobs
      .flatMap(job => {
        const jobCartons = readyByJob.get(job.id) ?? []
        if (jobCartons.length === 0) return []
        const indexes = jobCartons.map(carton => carton.index)
        return [{ poNumber: job.snapshot.number, product: job.snapshot.product, variant: job.snapshot.variant, count: jobCartons.length, cartons: cartonRanges(indexes, jobCartonTotal(job.snapshot, indexes)) }]
      })
      .sort((a, b) => byPoNumber(a.poNumber, b.poNumber))
    const contact = contactOf(producer)
    const frozen: ShipmentSheet = {
      number,
      printedAt: now.toISOString(),
      batch,
      note,
      sender: { name: senderName(contact, producer.labelName, producer.name), address: contact.address ?? '', phone: contact.phone ?? '' },
      recipient,
      rows,
    }
    await tx.insert(shipments).values({ id, producerId, number, period, seq, batch, status: 'siap_jalan', sheet: frozen, note, printedAt: now, printedBy: ctx.userId })
    await tx.insert(shipmentCartons).values(ready.map(carton => ({ shipmentId: id, cartonId: carton.id, jobId: carton.jobId, cartonIndex: carton.index, state: 'dicetak' as const })))
    await tx
      .update(cartons)
      .set({ shipmentId: id })
      .where(
        inArray(
          cartons.id,
          ready.map(carton => carton.id),
        ),
      )
    await recordAudit(
      tx,
      meta,
      {
        action: 'shipment.printed',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'shipment',
        targetId: id,
        reason: note,
        after: { number, poNumbers: rows.map(row => row.poNumber), cartons: ready.length },
      },
      now,
    )
    return { shipment: await shipmentRowOf(tx, id), sheet: frozen }
  })
}

export type ShippingPageData = {
  ready: ReadyView
  shipments: ShipmentRow[]
  requests: ReprintView[]
  lastDelivery: { at: string; by: string } | null
  sender: SenderView | null
  recipient: RecipientView
  producers: Array<{ id: string; name: string }>
}

export const shippingPage = async (ctx: AuthContext): Promise<ShippingPageData> => {
  const ownProducer = ctx.role === 'admin' ? ctx.producer : null
  const [ready, shipmentRows, requests, last, sender, recipient, producerRows] = await Promise.all([
    readyBatches(ctx),
    listShipments(ctx),
    shipmentReprints(ctx),
    lastDelivery(ctx),
    ownProducer ? senderContact(ctx, ownProducer.id) : Promise.resolve(null),
    shippingRecipient(),
    ctx.role === 'superadmin' ? db().select({ id: producers.id, name: producers.name }).from(producers).where(eq(producers.status, 'active')).orderBy(asc(producers.name)) : Promise.resolve([]),
  ])
  return { ready, shipments: shipmentRows, requests, lastDelivery: last, sender, recipient, producers: producerRows }
}
