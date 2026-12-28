import { createHash } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { AppError } from '@/domain/errors'
import { EVIDENCE_MIME, evidenceKind, evidenceProblem } from '@/domain/shipping/evidence'
import { shipmentPeriod } from '@/domain/shipping/numbering'
import { ALL_WITHDRAWN, type ShipmentRow } from '@/domain/shipping/shipment'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { cartons, producers, shipmentCartons, shipmentFiles, shipments } from '../db/schema'
import type { UploadedFile } from '../http'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { evidenceStore, type EvidenceStore } from '../storage/evidence'
import { lockShipmentScope } from './shipment-locks'
import { SHIPMENT_MISSING, shipmentRowOf, visibleShipment } from './shipment-service'

export const CARTON_MISMATCH = 'Pilihan kardus tidak cocok dengan surat jalan. Muat ulang halaman.'

const NAME_LIMIT = 200

const invalid = (message: string): AppError => new AppError('VALIDATION_FAILED', { message })

const cartonIdList = z.array(z.string().max(36)).max(5000)

const jsonOrNull = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const READING_INVALID = 'Hasil pembacaan surat jalan tidak valid. Baca ulang file.'

const readingProof = z.strictObject({ method: z.enum(['pdf', 'ocr']), pages: z.int().min(1).max(50), number: z.string().min(1).max(40) })

export type ReadingProof = z.infer<typeof readingProof>

export const parseReading = (text: string): ReadingProof => {
  const parsed = readingProof.safeParse(jsonOrNull(text))
  if (!parsed.success) throw invalid(READING_INVALID)
  return parsed.data
}

export const parseCartonIds = (text: string): string[] => {
  const parsed = cartonIdList.safeParse(jsonOrNull(text))
  if (!parsed.success) throw invalid(CARTON_MISMATCH)
  return parsed.data
}

const asciiName = (name: string): string => name.replace(/[^A-Za-z0-9 ._()-]/g, '_')

const encodedName = (name: string): string => encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)

export const contentDisposition = (name: string): string => `inline; filename="${asciiName(name)}"; filename*=UTF-8''${encodedName(name)}`

export const deliverShipment = async (
  ctx: AuthContext,
  id: string,
  input: { reading: ReadingProof; version: number; cartonIds: string[]; note: string | null; files: UploadedFile[] },
  meta: RequestMeta,
  now = new Date(),
  store?: EvidenceStore,
): Promise<{ shipment: ShipmentRow; delivered: number; returned: number }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Upload surat jalan dan Update dilakukan Admin produsen.' })
  const producerId = ctx.producer.id
  const problem = evidenceProblem(input.files)
  if (problem) throw invalid(problem)
  const target = await visibleShipment(db(), ctx, id)
  if (target.status !== 'siap_jalan') throw invalid(SHIPMENT_MISSING)
  if (input.reading.number !== target.number) throw invalid(`File yang dibaca adalah surat jalan ${input.reading.number}, bukan ${target.number}. Upload surat jalan yang benar.`)
  const [producer] = await db().select({ code: producers.code }).from(producers).where(eq(producers.id, producerId))
  if (!producer) throw new AppError('NOT_FOUND', { message: SHIPMENT_MISSING })
  const jobs = await db().selectDistinct({ id: shipmentCartons.jobId }).from(shipmentCartons).where(eq(shipmentCartons.shipmentId, target.id))
  const period = shipmentPeriod(now)
  const prepared = input.files.flatMap(file => {
    const kind = evidenceKind(file.bytes)
    if (!kind) return []
    const fileId = newId()
    return [
      {
        id: fileId,
        storedPath: `${producer.code}/${period}/${fileId}.${kind}`,
        originalName: file.name.slice(0, NAME_LIMIT),
        mime: EVIDENCE_MIME[kind],
        size: file.bytes.byteLength,
        sha256: createHash('sha256').update(file.bytes).digest('hex'),
        bytes: file.bytes,
      },
    ]
  })
  const disk = store ?? evidenceStore()
  const written: string[] = []
  const note = input.note?.trim() || null
  try {
    for (const file of prepared) {
      written.push(file.storedPath)
      await disk.write(file.storedPath, file.bytes)
    }
    return await db().transaction(async tx => {
      const scope = await lockShipmentScope(tx, producerId, { jobIds: jobs.map(job => job.id) })
      const [locked] = await tx.select().from(shipments).where(eq(shipments.id, id)).for('update')
      if (!locked || locked.status !== 'siap_jalan') throw invalid(SHIPMENT_MISSING)
      if (locked.version !== input.version) throw new AppError('VERSION_CONFLICT')
      const withdrawn = new Set(scope.cartons.filter(carton => carton.status === 'ditarik').map(carton => carton.id))
      const printed = (await tx.select().from(shipmentCartons).where(eq(shipmentCartons.shipmentId, id))).filter(link => link.state === 'dicetak')
      const open = printed.filter(link => !withdrawn.has(link.cartonId))
      if (printed.length > 0 && open.length === 0) throw invalid(ALL_WITHDRAWN)
      const openIds = new Set(open.map(link => link.cartonId))
      const chosen = [...new Set(input.cartonIds)]
      if (chosen.some(cartonId => !openIds.has(cartonId))) throw invalid(CARTON_MISMATCH)
      if (chosen.length === 0) throw invalid('Centang minimal satu kardus. Bila tidak ada yang sampai, batalkan surat jalannya.')
      const chosenIds = new Set(chosen)
      const returned = open.filter(link => !chosenIds.has(link.cartonId)).map(link => link.cartonId)
      await tx.update(cartons).set({ status: 'terkirim' }).where(inArray(cartons.id, chosen))
      await tx
        .update(shipmentCartons)
        .set({ state: 'diterima' })
        .where(and(eq(shipmentCartons.shipmentId, id), inArray(shipmentCartons.cartonId, chosen)))
      if (returned.length > 0) {
        await tx.update(cartons).set({ shipmentId: null }).where(inArray(cartons.id, returned))
        await tx
          .update(shipmentCartons)
          .set({ state: 'tidak_ikut' })
          .where(and(eq(shipmentCartons.shipmentId, id), inArray(shipmentCartons.cartonId, returned)))
      }
      const validationNo = locked.validationNo + 1
      await tx
        .update(shipments)
        .set({ status: 'terkirim', deliveredAt: now, deliveredBy: ctx.userId, deliveredNote: note, validationNo, version: locked.version + 1 })
        .where(eq(shipments.id, id))
      await tx.insert(shipmentFiles).values(
        prepared.map(file => ({
          id: file.id,
          shipmentId: id,
          validationNo,
          storedPath: file.storedPath,
          originalName: file.originalName,
          mime: file.mime,
          size: file.size,
          sha256: file.sha256,
          uploadedBy: ctx.userId,
          uploadedAt: now,
        })),
      )
      await recordAudit(
        tx,
        meta,
        {
          action: 'shipment.delivered',
          outcome: 'success',
          actorUserId: ctx.userId,
          actorSessionId: ctx.sessionId,
          targetType: 'shipment',
          targetId: id,
          reason: note,
          after: { number: locked.number, delivered: chosen.length, returned: returned.length, files: prepared.map(file => ({ name: file.originalName, sha256: file.sha256 })), reading: input.reading },
        },
        now,
      )
      return { shipment: await shipmentRowOf(tx, id), delivered: chosen.length, returned: returned.length }
    })
  } catch (error) {
    await Promise.all(written.map(storedPath => disk.remove(storedPath).catch(() => undefined)))
    throw error
  }
}

export const shipmentFile = async (ctx: AuthContext, shipmentId: string, fileId: string, meta: RequestMeta, store?: EvidenceStore): Promise<{ bytes: Uint8Array; mime: string; name: string }> => {
  await visibleShipment(db(), ctx, shipmentId)
  const [file] = await db()
    .select()
    .from(shipmentFiles)
    .where(and(eq(shipmentFiles.id, fileId), eq(shipmentFiles.shipmentId, shipmentId)))
  if (!file) throw new AppError('NOT_FOUND', { message: 'File surat jalan tidak ditemukan.' })
  const bytes = await (store ?? evidenceStore()).read(file.storedPath)
  if (!bytes) {
    process.stderr.write(`[${meta.requestId}] file surat jalan hilang: ${file.storedPath}\n`)
    throw new AppError('NOT_FOUND', { message: 'File surat jalan tidak ditemukan di server.' })
  }
  return { bytes, mime: file.mime, name: file.originalName }
}
