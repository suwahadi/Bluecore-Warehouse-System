import { z } from 'zod'
import { ACCOUNT_STATUSES } from '@/domain/account'
import { USERNAME_PATTERN, USERNAME_RULE } from '@/domain/credentials'
import { normalizeMarkers, RECORDING_CONTAINERS } from '@/domain/packing/recording'
import { normalizePhone, PHONE_RULE } from '@/domain/phone'
import { CARTON_FILTER_STATUSES, CARTON_FILTER_WEIGHTS } from '@/domain/po/carton-filter'
import { RECORDING_KINDS } from '@/domain/recordings/rules'
import { ROLES } from '@/domain/roles'

const NO_CONTROL_CHARS = /^[^\p{Cc}\p{Cf}]*$/u
const NO_CONTROL_CHARS_EXCEPT_LINE_BREAKS = /^(?:[^\p{Cc}\p{Cf}]|[\r\n])*$/u
const SECRET_MAX = 512

const personName = z
  .string({ error: 'Nama wajib diisi.' })
  .trim()
  .min(2, 'Nama minimal 2 karakter.')
  .max(80, 'Nama maksimal 80 karakter.')
  .regex(NO_CONTROL_CHARS, 'Nama berisi karakter yang tidak diizinkan.')

const reason = z
  .string({ error: 'Alasan wajib diisi.' })
  .trim()
  .min(3, 'Alasan minimal 3 karakter.')
  .max(200, 'Alasan maksimal 200 karakter.')
  .regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.')

const email = z
  .email('Format email tidak valid.')
  .max(254)
  .transform(value => value.toLowerCase())

const phone = z
  .string({ error: PHONE_RULE })
  .max(32, PHONE_RULE)
  .refine(value => normalizePhone(value) !== null, PHONE_RULE)
  .transform(value => normalizePhone(value) ?? value)

const username = z.string({ error: 'Username wajib diisi.' }).trim().toLowerCase().regex(USERNAME_PATTERN, USERNAME_RULE)
const secret = (label: string) => z.string({ error: `${label} wajib diisi.` }).max(SECRET_MAX, `${label} terlalu panjang.`)

const entityId = z.uuid('ID tidak valid.')
const version = z.number({ error: 'Versi data wajib dikirim.' }).int().min(1)
const role = z.enum(ROLES, { error: 'Peran tidak dikenal.' })
const activeStatus = z.enum(['active', 'inactive'])

export const loginBody = z.strictObject({
  username: z.string({ error: 'Isi username dan password.' }).max(64),
  password: secret('Password'),
})

export const changePasswordBody = z.strictObject({
  currentPassword: secret('Password saat ini'),
  newPassword: secret('Password baru'),
})

export const stepUpBody = z.strictObject({ password: secret('Password') })

const changeNote = z
  .string({ error: 'Isi catatan perubahan.' })
  .trim()
  .min(3, 'Isi catatan perubahan.')
  .max(200, 'Catatan paling banyak 200 karakter.')
  .regex(NO_CONTROL_CHARS, 'Catatan berisi karakter yang tidak diizinkan.')

const producerName = z.string({ error: 'Nama produsen wajib diisi.' }).trim().min(2, 'Nama produsen minimal 2 karakter.').max(80, 'Nama produsen maksimal 80 karakter.').regex(NO_CONTROL_CHARS)

const producerCode = z
  .string({ error: 'Kode produsen wajib diisi.' })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{4}$/, 'Kode produsen tepat 4 huruf, misalnya CNTG.')
const manufacturerNo = z.int('Nomor manufacturer 1 sampai 99.').min(1, 'Nomor manufacturer 1 sampai 99.').max(99, 'Nomor manufacturer 1 sampai 99.').nullable()
const labelName = z
  .string()
  .trim()
  .max(60, 'Nama di label maksimal 60 karakter.')
  .regex(NO_CONTROL_CHARS, 'Nama di label berisi karakter yang tidak diizinkan.')
  .transform(value => value || null)
  .nullable()

export const createProducerBody = z.strictObject({
  code: producerCode,
  name: producerName,
  manufacturerNo: manufacturerNo.optional(),
  labelName: labelName.optional(),
  note: changeNote,
})

export const updateProducerBody = z
  .strictObject({
    version,
    code: producerCode.optional(),
    name: producerName.optional(),
    status: activeStatus.optional(),
    manufacturerNo: manufacturerNo.optional(),
    labelName: labelName.optional(),
  })
  .refine(value => Object.entries(value).some(([key, item]) => key !== 'version' && item !== undefined), { message: 'Tidak ada data yang diubah.' })

export const createUserBody = z.strictObject({
  name: personName,
  username,
  password: secret('Password'),
  role,
  producerId: entityId.nullable().optional(),
  email: email.nullable().optional(),
  phone: phone.nullable().optional(),
  defaultStationId: entityId.nullable().optional(),
  status: z.enum(['active', 'invited']).default('active'),
})

export const updateUserBody = z
  .strictObject({
    version,
    name: personName.optional(),
    username: username.optional(),
    email: email.nullable().optional(),
    phone: phone.nullable().optional(),
    defaultStationId: entityId.nullable().optional(),
  })
  .refine(value => [value.name, value.username, value.email, value.phone, value.defaultStationId].some(field => field !== undefined), {
    message: 'Tidak ada data yang diubah.',
  })

export const changeRoleBody = z.strictObject({ version, role, producerId: entityId.nullable().optional(), reason })

export const resetPasswordBody = z.strictObject({ password: secret('Password'), reason })

export const statusChangeBody = z.strictObject({ version, reason })

export const reasonBody = z.strictObject({ reason })

const screenIssue = z.int().min(1)

export const poDeleteBody = z.strictObject({ issue: screenIssue, reason: z.string().trim().max(200, 'Alasan maksimal 200 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.').optional() })

const stationName = z.string().trim().min(2, 'Nama stasiun minimal 2 karakter.').max(40, 'Nama stasiun maksimal 40 karakter.').regex(NO_CONTROL_CHARS)

export const createStationBody = z.strictObject({ name: stationName.optional() })

export const updateStationBody = z
  .strictObject({ version, name: stationName.optional(), status: activeStatus.optional() })
  .refine(value => value.name !== undefined || value.status !== undefined, { message: 'Tidak ada data yang diubah.' })

const limit = z.coerce.number().int().min(1).max(100).default(25)
const cursor = z.string().max(200).optional()

export const listUsersQuery = z.strictObject({
  q: z.string().trim().max(80).optional(),
  role: role.optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  producerId: entityId.optional(),
  cursor,
  limit,
})

export const auditQuery = z.strictObject({
  action: z.string().max(64).optional(),
  outcome: z.enum(['success', 'denied', 'failed']).optional(),
  actorUserId: entityId.optional(),
  targetType: z.string().max(32).optional(),
  targetId: z.string().max(64).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  cursor,
  limit,
})

export const auditExportQuery = auditQuery.omit({ cursor: true, limit: true })

export const idParam = entityId

export const noteBody = z.strictObject({
  note: z.string().trim().max(200, 'Catatan maksimal 200 karakter.').regex(NO_CONTROL_CHARS, 'Catatan berisi karakter yang tidak diizinkan.').nullable().optional(),
})

export const importApplyBody = z.strictObject({
  ...noteBody.shape,
  replace: z.array(z.string().max(160)).max(20_000, 'Paling banyak 20.000 PO.').optional(),
  includeDeleted: z.boolean().optional(),
})

export const restoreBody = z.strictObject({ ...noteBody.shape, includeDeleted: z.boolean().optional() })

export const restorePreviewQuery = z.strictObject({ includeDeleted: z.literal('1').optional() })

export const lotsBody = z.strictObject({
  issue: screenIssue.optional(),
  lots: z.array(z.strictObject({ producedOn: z.string().max(10), seq: z.int(), from: z.int() })).max(99, 'Paling banyak 99 batch.'),
})

const poInputShape = {
  producerId: z.string().max(36),
  number: z.string().max(100),
  issued: z.string().max(10),
  planned: z.string().max(10),
  deadline: z.string().max(10),
  ean13: z.string().max(13),
  qty: z.int(),
}

export const poCreateBody = z.strictObject({ ...poInputShape, ...noteBody.shape })

export const poCheckBody = z.strictObject({ ...poInputShape, editId: z.string().max(36).nullable() })

export const poEditBody = z.strictObject({ ...poInputShape, issue: screenIssue, reason })

export const poRejectBody = z.strictObject({
  issue: screenIssue,
  reason: z.string().trim().max(200, 'Alasan maksimal 200 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.'),
  issued: z.string().max(10),
  deadline: z.string().max(10),
  product: z.strictObject({ ean13: z.string().max(13), qty: z.int() }).nullable(),
})

export const poExportBody = z.strictObject({ ids: z.array(z.uuid()).min(1).max(5000).nullable() })

export const unpackBody = z.strictObject({ reason: z.string().max(300, 'Alasan maksimal 300 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.'), packedAt: z.string().max(40) })

export const batchLabelsBody = z.strictObject({ issue: screenIssue.optional(), size: z.enum(['kecil', 'besar']), sheet: z.enum(['a3', 'tj']).optional(), requestId: z.string().max(36).optional() })

const reprintReason = z.string().max(120, 'Alasan maksimal 120 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.')

export const reprintRequestBody = z.discriminatedUnion('kind', [
  z.strictObject({ issue: screenIssue.optional(), kind: z.literal('label'), from: z.int(), to: z.int(), reason: reprintReason }),
  z.strictObject({ issue: screenIssue.optional(), kind: z.literal('batch'), reason: reprintReason }),
])

export const reprintProgressBody = z.strictObject({ version, lastPrinted: z.int().nullable() })

export const reprintDecisionBody = z.strictObject({
  version,
  approve: z.boolean(),
  note: z.string().max(200, 'Alasan maksimal 200 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.'),
})

export const announcementBody = z.strictObject({
  text: z.string().max(400, 'Isi pengumuman maksimal 300 karakter.').regex(NO_CONTROL_CHARS_EXCEPT_LINE_BREAKS, 'Isi pengumuman berisi karakter yang tidak diizinkan.'),
  until: z.iso.date('Tanggal "Berlaku sampai" harus hari ini atau setelahnya.'),
  producerIds: z.array(entityId).max(200).optional(),
})

export const reprintListQuery = z.strictObject({ status: z.enum(['menunggu', 'disetujui', 'ditolak', 'sebagian', 'dipakai', 'batal']).optional() })

export const printBody = z.union([z.strictObject({ issue: screenIssue.optional(), from: z.int(), to: z.int() }), z.strictObject({ issue: screenIssue.optional(), requestId: z.string().max(36) })])

export const packingOpenBody = z.strictObject({ text: z.string().max(120) })

export const openIdBody = z.strictObject({ openId: z.string().max(36) })

export const holdBody = z.strictObject({ openId: z.string().max(36), qty: z.int(), reason: z.string().max(200).regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.') })

export const cancelPackingBody = z.strictObject({ openId: z.string().max(36), scanned: z.int().min(0), lack: z.boolean() })

const recordingBody = z.strictObject({
  id: z.string().max(36),
  path: z.string().max(200),
  container: z.enum(RECORDING_CONTAINERS).optional(),
  bytes: z.int(),
  durationMs: z.int(),
  sha256: z.string().max(64),
  startedAt: z.string().max(40),
  endedAt: z.string().max(40),
  audio: z.boolean(),
  device: z.strictObject({ id: z.string().max(60), name: z.string().max(60) }),
})

export const closeCartonBody = z.strictObject({
  openId: z.string().max(36),
  scanned: z.int().min(0),
  weightGrams: z.int(),
  recording: recordingBody,
  labelText: z.string().max(40),
  weightConfirmation: z.strictObject({ check: z.enum(['menyimpang', 'manual']), labelGrams: z.int().nullable() }).nullable(),
  wrongScans: z.int().min(0).max(10_000).optional(),
  typedInputs: z.int().min(0).max(10_000).optional(),
  markers: z
    .array(z.strictObject({ at: z.number(), text: z.string() }))
    .transform(normalizeMarkers)
    .optional(),
})

export const retargetBody = z.strictObject({ openId: z.string().max(36), labelText: z.string().max(40) })

const contactText = (label: string, max: number) =>
  z
    .string({ error: `${label} wajib dikirim.` })
    .trim()
    .max(max, `${label} paling banyak ${max} karakter.`)
    .regex(NO_CONTROL_CHARS, `${label} berisi karakter yang tidak diizinkan.`)

export const senderContactBody = z.strictObject({ version, name: contactText('Nama', 80), address: contactText('Alamat', 200), phone: contactText('Telp', 40), note: changeNote })

export const recipientBody = z.strictObject({
  version: z.number({ error: 'Versi data wajib dikirim.' }).int().min(0),
  name: contactText('Nama', 80),
  contact: contactText('Kontak', 80),
  address: contactText('Alamat', 200),
  phone: contactText('Telp', 40),
  note: changeNote,
})

export const shipmentPrintBody = z.strictObject({
  poIds: z.array(entityId, { error: 'Pilih PO yang siap kirim.' }).max(500, 'Paling banyak 500 PO.'),
  note: z
    .string()
    .max(300, 'Catatan paling banyak 300 karakter.')
    .regex(NO_CONTROL_CHARS_EXCEPT_LINE_BREAKS, 'Catatan berisi karakter yang tidak diizinkan.')
    .transform(value => value.replace(/\s*[\r\n]+\s*/g, ' '))
    .nullable(),
})

export const deliverFields = z.strictObject({
  reading: z.string({ error: 'Baca file surat jalan dulu sebelum Update.' }).max(500, 'Hasil pembacaan surat jalan tidak valid. Baca ulang file.'),
  version: z.string({ error: 'Versi data wajib dikirim.' }).regex(/^\d{1,9}$/, 'Versi data tidak valid.'),
  cartonIds: z.string({ error: 'Pilihan kardus tidak cocok dengan surat jalan. Muat ulang halaman.' }).max(200_000, 'Pilihan kardus tidak cocok dengan surat jalan. Muat ulang halaman.'),
  note: z.string().max(300, 'Catatan paling banyak 300 karakter.').regex(NO_CONTROL_CHARS, 'Catatan berisi karakter yang tidak diizinkan.').optional(),
})

export const shipmentCancelBody = z.strictObject({
  version,
  reason: z.string({ error: 'Isi alasan pembatalan.' }).max(300, 'Alasan maksimal 300 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.'),
})

export const shipmentReprintRequestBody = z.strictObject({
  reason: z.string({ error: 'Isi alasan cetak ulang.' }).max(120, 'Alasan maksimal 120 karakter.').regex(NO_CONTROL_CHARS, 'Alasan berisi karakter yang tidak diizinkan.'),
})

export const shipmentReprintBody = z.strictObject({ requestId: entityId })

export const recordingListQuery = z.strictObject({
  cari: z.string().max(120).optional(),
  jenis: z.enum(RECORDING_KINDS).optional(),
  stasiun: z.string().max(20).optional(),
  packer: entityId.optional(),
  tanggal: z.iso.date().optional(),
  produsen: entityId.optional(),
  halaman: z.coerce.number().int().min(1).max(10000).optional(),
})

export const cartonListQuery = z.strictObject({
  cari: z.string().max(120).optional(),
  produsen: entityId.optional(),
  po: z.string().max(100).optional(),
  status: z.enum(CARTON_FILTER_STATUSES).optional(),
  berat: z.enum(CARTON_FILTER_WEIGHTS).optional(),
})

export const recordingHoldBody = z.strictObject({ hold: z.boolean() })
