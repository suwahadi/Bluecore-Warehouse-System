import { z } from 'zod'
import { ACCOUNT_STATUSES } from '@/domain/account'
import { ERROR_STATUS, type ErrorCode } from '@/domain/errors'
import { RECORDING_STATUSES } from '@/domain/recordings/rules'
import { ROLES } from '@/domain/roles'
import { SHOWN_STATUSES } from '@/domain/po/status'
import { BOX_NAMES } from '@/domain/sources/boxes'
import { SOURCE_KINDS } from '@/domain/sources/versions'

const timestamp = z.iso.datetime()
const role = z.enum(ROLES)
const activeStatus = z.enum(['active', 'inactive'])
const accountStatus = z.enum(ACCOUNT_STATUSES)

export const errorResponse = z.strictObject({
  error: z.strictObject({
    code: z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
})

const sessionWindow = z.strictObject({ idleExpiresAt: timestamp, absoluteExpiresAt: timestamp })

const producerRef = z.strictObject({ id: z.uuid(), code: z.string(), name: z.string() })

const sessionUser = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  username: z.string(),
  role,
  roleLabel: z.string(),
  producer: producerRef.nullable(),
  station: z.string().nullable(),
})

export const loginResponse = z.strictObject({
  user: sessionUser,
  permissions: z.array(z.string()),
  mustChangePassword: z.boolean(),
  session: sessionWindow,
})

export const meResponse = z.strictObject({
  user: sessionUser,
  permissions: z.array(z.string()),
  mustChangePassword: z.boolean(),
  stepUpUntil: timestamp.nullable(),
  session: sessionWindow,
})

export const passwordChangedResponse = z.strictObject({ mustChangePassword: z.literal(false), otherSessionsRevoked: z.int() })

export const stepUpResponse = z.strictObject({ stepUpUntil: timestamp })

const userSummary = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  username: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  role,
  status: accountStatus,
  producer: producerRef.nullable(),
  station: z.strictObject({ id: z.uuid(), code: z.string(), name: z.string() }).nullable(),
  mustChangePassword: z.boolean(),
  passwordChangedAt: timestamp,
  lastLoginAt: timestamp.nullable(),
  version: z.int(),
  createdAt: timestamp,
  updatedAt: timestamp,
})

export const userEnvelope = z.strictObject({ user: userSummary })

export const userList = z.strictObject({ items: z.array(userSummary), nextCursor: z.string().nullable() })

const sessionItem = z.strictObject({
  id: z.uuid(),
  createdAt: timestamp,
  lastSeenAt: timestamp,
  idleExpiresAt: timestamp,
  absoluteExpiresAt: timestamp,
  ip: z.string(),
  userAgent: z.string(),
})

export const sessionList = z.strictObject({ items: z.array(sessionItem) })

export const userDetail = z.strictObject({
  user: userSummary,
  sessions: z.array(sessionItem),
  recentAudit: z.array(
    z.strictObject({
      id: z.int(),
      occurredAt: timestamp,
      action: z.string(),
      outcome: z.enum(['success', 'denied', 'failed']),
      actorUserId: z.uuid().nullable(),
      reason: z.string().nullable(),
    }),
  ),
})

const producer = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  manufacturerNo: z.int().nullable(),
  labelName: z.string().nullable(),
  status: activeStatus,
  activeAdmins: z.int(),
  hasPurchaseOrders: z.boolean(),
  version: z.int(),
})

export const producerEnvelope = z.strictObject({ producer })

export const producerList = z.strictObject({ items: z.array(producer) })

const station = z.strictObject({ id: z.uuid(), code: z.string(), name: z.string(), status: activeStatus, version: z.int() })

export const stationEnvelope = z.strictObject({ station })

export const stationList = z.strictObject({ items: z.array(station) })

export const roleMatrix = z.strictObject({
  roles: z.array(z.strictObject({ role, label: z.string(), description: z.string(), needsProducer: z.boolean() })),
  permissions: z.array(z.strictObject({ key: z.string(), label: z.string(), phase: z.int(), stepUp: z.boolean(), roles: z.array(role) })),
})

export const auditList = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.int(),
      occurredAt: timestamp,
      action: z.string(),
      outcome: z.enum(['success', 'denied', 'failed']),
      actorUserId: z.uuid().nullable(),
      actorName: z.string().nullable(),
      targetType: z.string().nullable(),
      targetId: z.string().nullable(),
      reason: z.string().nullable(),
      before: z.unknown(),
      after: z.unknown(),
      ip: z.string().nullable(),
      userAgent: z.string().nullable(),
      requestId: z.string().nullable(),
    }),
  ),
  nextCursor: z.string().nullable(),
})

export const healthResponse = z.strictObject({ status: z.enum(['ok', 'unavailable']) })

const sourceKind = z.enum(SOURCE_KINDS)
const versionOrigin = z.enum(['impor', 'aplikasi', 'pulihkan'])
const diffRow = z.strictObject({ key: z.string(), label: z.string(), value: z.string() })
const changedRow = z.strictObject({ key: z.string(), label: z.string(), before: z.string(), after: z.string() })
const diffViewShape = {
  summary: z.string(),
  totals: z.strictObject({ added: z.int(), changed: z.int(), removed: z.int() }),
  added: z.array(diffRow),
  changed: z.array(changedRow),
  removed: z.array(diffRow),
}

const dataSource = z.strictObject({
  source: sourceKind,
  name: z.string(),
  file: z.string(),
  use: z.string(),
  active: z.strictObject({ n: z.int(), label: z.string(), origin: versionOrigin, createdAt: timestamp, createdBy: z.string() }).nullable(),
})

export const dataSourceList = z.strictObject({ items: z.array(dataSource) })

export const dataSourceEnvelope = z.strictObject({ source: dataSource })

export const importReviewEnvelope = z.strictObject({
  review: z.strictObject({
    id: z.uuid(),
    source: sourceKind,
    label: z.string(),
    rowCount: z.int(),
    ...diffViewShape,
    problems: z.array(z.string()),
    warnings: z.array(z.string()),
    expiresAt: timestamp,
    tabs: z.strictObject({ read: z.array(z.strictObject({ name: z.string(), orders: z.int() })), skipped: z.array(z.string()) }).nullable(),
    merge: z
      .strictObject({
        same: z.int(),
        conflicts: z.array(
          z.strictObject({
            key: z.string(),
            number: z.string(),
            label: z.string(),
            changes: z.array(z.strictObject({ label: z.string(), before: z.string(), after: z.string() })),
            locked: z.string().nullable(),
            notes: z.array(z.string()),
          }),
        ),
        missingColumns: z.array(z.string()),
        deleted: z.array(z.string()),
      })
      .nullable(),
  }),
})

export const restorePreviewEnvelope = z.strictObject({
  preview: z.strictObject({ ...diffViewShape, problems: z.array(z.string()), warnings: z.array(z.string()), deleted: z.array(z.string()) }),
})

export const versionList = z.strictObject({
  items: z.array(
    z.strictObject({ n: z.int(), label: z.string(), origin: versionOrigin, note: z.string().nullable(), summary: z.string(), createdAt: timestamp, createdBy: z.string(), active: z.boolean() }),
  ),
})

export const versionRowsEnvelope = z.strictObject({ rows: z.array(diffRow) })

export const sourceHistoryList = z.strictObject({
  items: z.array(
    z.strictObject({ source: sourceKind, n: z.int(), label: z.string(), origin: versionOrigin, note: z.string().nullable(), summary: z.string(), createdAt: timestamp, createdBy: z.string() }),
  ),
})

export const productCodeList = z.strictObject({
  items: z.array(
    z.strictObject({
      ean13: z.string(),
      code: z.string().nullable(),
      name: z.string(),
      size: z.string(),
      producerName: z.string(),
      bnPrefixes: z.array(z.string()),
      poCount: z.int(),
      producerNames: z.array(z.string()),
      status: z.enum(['Cocok', 'Perlu review']),
      reasons: z.array(z.string()),
    }),
  ),
  manufacturers: z.array(z.strictObject({ m: z.int(), name: z.string() })),
  warnings: z.array(z.string()),
})

const shownStatus = z.enum(SHOWN_STATUSES)

const poItemShape = {
  id: z.string(),
  producer: z.strictObject({ id: z.string(), code: z.string(), name: z.string() }),
  no: z.int(),
  number: z.string(),
  issue: z.int(),
  origin: z.enum(['file', 'aplikasi']),
  planned: z.string(),
  issued: z.string(),
  deadline: z.string(),
  product: z.string(),
  variant: z.string(),
  code: z.string().nullable(),
  sku: z.string(),
  ean13: z.string().nullable(),
  qty: z.int(),
  perBox: z.int().nullable(),
  box: z.string().nullable(),
  cartons: z.strictObject({ full: z.int(), rest: z.int(), total: z.int() }),
  cartonsDone: z.int(),
  cartonsLeft: z.int(),
  status: shownStatus,
  notes: z.array(z.string()),
  late: z.boolean(),
  producing: z.boolean(),
  reprintOk: z.boolean(),
}

const reprintView = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['label', 'batch', 'sj']),
  poId: z.uuid().nullable(),
  number: z.string(),
  producer: z.string(),
  label: z.string(),
  cartons: z.array(z.int()),
  used: z.array(z.int()),
  pending: z.array(z.int()),
  reason: z.string(),
  by: z.string(),
  at: timestamp,
  status: z.enum(['menunggu', 'disetujui', 'ditolak', 'sebagian', 'dipakai', 'batal']),
  decidedBy: z.string().nullable(),
  decidedAt: timestamp.nullable(),
  note: z.string().nullable(),
  shipmentId: z.uuid().nullable(),
  version: z.int(),
})

export const reprintList = z.strictObject({ items: z.array(reprintView) })

export const reprintEnvelope = z.strictObject({ request: reprintView })

const announcementView = z.strictObject({
  id: z.uuid(),
  audience: z.enum(['admin', 'staff']),
  text: z.string(),
  until: z.iso.date(),
  at: timestamp,
  by: z.string(),
  producers: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
})

export const announcementEnvelope = z.strictObject({ announcement: announcementView })

const lot = z.strictObject({ id: z.string(), producedOn: z.string(), seq: z.int(), bn: z.string(), ed: z.string(), from: z.int(), to: z.int(), by: z.string(), at: z.string() })

const cartonRow = z.strictObject({
  id: z.string().nullable(),
  index: z.int(),
  code: z.string().nullable(),
  barcode: z.string().nullable(),
  qty: z.int(),
  bn: z.string().nullable(),
  print: z.strictObject({ by: z.string(), count: z.int(), reason: z.string().nullable(), at: timestamp }).nullable(),
  status: z.enum(['Siap packing', 'Dipacking', 'Selesai packing', 'Siap jalan', 'Terkirim', 'Ditarik']).nullable(),
  shipment: z.string().nullable(),
  packing: z
    .strictObject({
      by: z.string(),
      done: z.boolean(),
      weightGrams: z.int().nullable(),
      at: timestamp.nullable(),
      weightCheck: z.enum(['sesuai', 'menyimpang', 'manual']).nullable(),
      labelGrams: z.int().nullable(),
      diffGrams: z.int().nullable(),
      confirmedAt: timestamp.nullable(),
    })
    .nullable(),
  cancellations: z.array(z.strictObject({ at: timestamp, by: z.string(), reason: z.string() })),
})

export const poList = z.strictObject({ items: z.array(z.strictObject(poItemShape)) })

const poDetail = z.strictObject({
  ...poItemShape,
  manufacturerNo: z.int().nullable(),
  cartonWeightGrams: z.int().nullable(),
  job: z.strictObject({ lots: z.array(lot), cartons: z.array(cartonRow) }).nullable(),
  peerLots: z.array(z.strictObject({ ean13: z.string(), code: z.string(), producedOn: z.string(), seq: z.int() })),
  numbers: z.strictObject({ asked: z.int(), packed: z.int(), held: z.int(), left: z.int() }),
  changes: z.array(z.string()),
  problems: z.array(z.string()),
  lockState: z.enum(['none', 'prepared', 'printed']),
  sticker: z.strictObject({ producerLabel: z.string() }),
  packingNotes: z.array(z.string()),
  batchLabels: z.array(z.strictObject({ at: z.string(), by: z.string(), size: z.enum(['kecil', 'besar']), sheet: z.enum(['a3', 'tj']) })),
  reprints: z.array(reprintView.extend({ left: z.array(z.int()) })),
})

export const storedPoEnvelope = z.strictObject({
  storedPurchaseOrder: z.strictObject({
    id: z.uuid(),
    kind: z.enum(['selesai', 'reject']),
    poId: z.uuid().nullable(),
    number: z.string(),
    issue: z.int(),
    producer: z.strictObject({ id: z.uuid(), name: z.string() }),
    product: z.string(),
    variant: z.string(),
    qty: z.int(),
    total: z.int(),
    issued: z.string(),
    deadline: z.string(),
    closedAt: timestamp,
    shipments: z.array(z.string()),
    perBox: z.int().nullable(),
    box: z.string().nullable(),
    ean13: z.string().nullable(),
    lots: z.array(lot),
    cartons: z.array(cartonRow),
    rejected: z.strictObject({ reason: z.string(), by: z.string(), at: timestamp }).nullable(),
  }),
})

export const poDetailEnvelope = z.strictObject({ purchaseOrder: poDetail })

const sticker = z.strictObject({
  index: z.int(),
  total: z.int(),
  code: z.string(),
  number: z.string(),
  product: z.string(),
  variant: z.string(),
  qty: z.int(),
  box: z.enum(BOX_NAMES).nullable(),
  ean13: z.string(),
  bn: z.string(),
  ed: z.string(),
  producerLabel: z.string(),
  barcode: z.string().nullable(),
  weightGrams: z.int().nullable(),
})

export const batchLabelsResult = z.strictObject({ bn: z.string(), ed: z.string(), count: z.int(), message: z.string(), purchaseOrder: poDetail })

export const printResult = z.strictObject({ runId: z.string(), message: z.string(), stickers: z.array(sticker), purchaseOrder: poDetail })

export const poItemEnvelope = z.strictObject({ purchaseOrder: z.strictObject(poItemShape) })

export const poCheck = z.strictObject({ problems: z.array(z.string()), warnings: z.array(z.string()), rows: z.array(z.tuple([z.string(), z.string()])) })

const packingCarton = z.strictObject({
  id: z.string(),
  code: z.string(),
  barcode: z.string().nullable(),
  index: z.int(),
  total: z.int(),
  number: z.string(),
  issue: z.int(),
  producer: z.string(),
  product: z.string(),
  variant: z.string(),
  ean13: z.string(),
  qty: z.int(),
  box: z.string().nullable(),
  bn: z.string(),
  ed: z.string(),
  label: z.string().nullable(),
  labelWeightGrams: z.int().nullable(),
  rejectedLabels: z.array(z.string()),
  poCartons: z.array(z.strictObject({ index: z.int(), status: z.enum(['siap', 'packing', 'selesai', 'terkirim', 'belum']), qty: z.int(), scanned: z.int().nullable() })),
})

export const packingOpened = z.strictObject({ openId: z.string(), carton: packingCarton })

const stationRow = { number: z.string(), issue: z.int(), index: z.int(), total: z.int(), product: z.string(), variant: z.string() }

export const packingStation = z.strictObject({
  station: z.string(),
  doneToday: z.array(z.strictObject({ ...stationRow, weightGrams: z.int() })),
  pending: z.array(z.strictObject(stationRow)),
  pendingTotal: z.int(),
})

export const packingMessage = z.strictObject({ message: z.string() })

const senderContactView = z.strictObject({ name: z.string().nullable(), address: z.string().nullable(), phone: z.string().nullable() })

export const senderEnvelope = z.strictObject({
  sender: z.strictObject({
    producer: z.strictObject({ id: z.string(), code: z.string(), name: z.string(), labelName: z.string().nullable() }),
    contact: senderContactView,
    version: z.int(),
  }),
})

export const recipientView = z.strictObject({ name: z.string(), contact: z.string(), address: z.string(), phone: z.string() })

export const recipientEnvelope = z.strictObject({ recipient: recipientView.nullable(), version: z.int() })

const shipmentStatus = z.enum(['siap_jalan', 'terkirim', 'batal'])

const shipmentFileView = z.strictObject({ id: z.string(), name: z.string(), size: z.int(), at: timestamp, current: z.boolean() })

export const shipmentRowView = z.strictObject({
  id: z.string(),
  number: z.string(),
  producer: z.strictObject({ id: z.string(), code: z.string(), name: z.string() }),
  status: shipmentStatus,
  batch: z.string().nullable(),
  poNumbers: z.array(z.string()),
  cartons: z.strictObject({ printed: z.int(), delivered: z.int(), open: z.int(), withdrawn: z.int() }),
  printed: z.strictObject({ at: timestamp, by: z.string(), note: z.string().nullable() }),
  delivered: z.strictObject({ at: timestamp, by: z.string(), note: z.string().nullable() }).nullable(),
  cancelled: z.strictObject({ at: timestamp, by: z.string(), reason: z.string() }).nullable(),
  files: z.array(shipmentFileView),
  reprint: z.strictObject({ id: z.string(), status: z.enum(['menunggu', 'disetujui']) }).nullable(),
  version: z.int(),
})

export const shipmentList = z.strictObject({ items: z.array(shipmentRowView) })

export const shipmentSheetView = z.strictObject({
  number: z.string(),
  printedAt: timestamp,
  batch: z.string().nullable(),
  note: z.string().nullable(),
  sender: z.strictObject({ name: z.string(), address: z.string(), phone: z.string() }),
  recipient: recipientView,
  rows: z.array(z.strictObject({ poNumber: z.string(), product: z.string(), variant: z.string(), count: z.int(), cartons: z.string() })),
})

export const shipmentPrinted = z.strictObject({ shipment: shipmentRowView, sheet: shipmentSheetView })

export const shipmentDetailEnvelope = z.strictObject({
  shipment: z.strictObject({
    id: z.string(),
    number: z.string(),
    batch: z.string().nullable(),
    status: shipmentStatus,
    version: z.int(),
    files: z.array(shipmentFileView),
    pos: z.array(
      z.strictObject({
        number: z.string(),
        product: z.string(),
        variant: z.string(),
        total: z.int(),
        cartons: z.array(z.strictObject({ id: z.string(), index: z.int(), code: z.string(), state: z.enum(['dicetak', 'diterima', 'tidak_ikut', 'ditarik']), pcs: z.int() })),
      }),
    ),
  }),
})

export const shipmentDelivered = z.strictObject({ shipment: shipmentRowView, delivered: z.int(), returned: z.int() })

export const shipmentCancelled = z.strictObject({ outcome: z.enum(['cancelled', 'unvalidated']), shipment: shipmentRowView })

export const shipmentReprinted = z.strictObject({ sheet: shipmentSheetView })

const cartonCount = z.int().min(0)

export const monitorEnvelope = z.strictObject({
  producer: z.string(),
  stats: z.strictObject({
    target: cartonCount,
    targetDone: cartonCount,
    targetBatch: cartonCount,
    produksiPo: cartonCount,
    packedToday: cartonCount,
    ready: cartonCount,
    packing: cartonCount,
    siapJalan: cartonCount,
    toShip: cartonCount,
    backlog: cartonCount,
    readyToday: cartonCount,
  }),
  at: timestamp,
})

export const recordingUploadResponse = z.strictObject({ uploaded: z.boolean() })

export const pendingRecordingsResponse = z.strictObject({ items: z.array(z.strictObject({ id: z.uuid(), path: z.string(), bytes: z.int() })) })

const recordingListItem = z.strictObject({
  id: z.uuid(),
  producer: z.string(),
  number: z.string(),
  product: z.string(),
  variant: z.string(),
  cartonIndex: z.int(),
  cartonTotal: z.int(),
  cartonCode: z.string(),
  startedAt: timestamp,
  durationMs: z.int(),
  packer: z.string().nullable(),
  station: z.string().nullable(),
  typedInputs: z.int().nullable(),
  status: z.enum(RECORDING_STATUSES),
  cancelled: z.boolean(),
  held: z.boolean(),
  issue: z.int(),
  rejected: z.strictObject({ reason: z.string(), at: timestamp }).nullable(),
})

const kindCounts = z.strictObject({ semua: z.int(), packing: z.int(), dibatalkan: z.int(), manual: z.int(), hold: z.int() })

const namedRef = z.strictObject({ id: z.uuid(), name: z.string() })

export const recordingPage = z.strictObject({
  items: z.array(recordingListItem),
  total: z.int(),
  page: z.int(),
  pageSize: z.literal(25),
  counts: kindCounts,
  options: z.strictObject({ stations: z.array(z.string()), packers: z.array(namedRef), producers: z.array(namedRef) }),
})

export const recordingDetailResponse = recordingListItem.extend({
  bytes: z.int(),
  sha256: z.string(),
  deviceName: z.string(),
  audio: z.boolean(),
  scanned: z.int().nullable(),
  wrongScans: z.int().nullable(),
  weightGrams: z.int().nullable(),
  weightCheck: z.enum(['sesuai', 'menyimpang', 'manual']).nullable(),
  markers: z.array(z.strictObject({ at: z.int(), text: z.string() })),
  items: z.array(z.strictObject({ product: z.string(), variant: z.string(), bn: z.string(), ed: z.string(), qty: z.int(), scanned: z.int().nullable() })),
  cancellation: z.strictObject({ by: z.string(), reason: z.string(), at: timestamp }).nullable(),
  hold: z.strictObject({ by: z.string(), role: z.enum(['superadmin', 'admin']), at: timestamp }).nullable(),
  uploadedAt: timestamp.nullable(),
  purgedAt: timestamp.nullable(),
  canReleaseHold: z.boolean(),
})

export const playLinkResponse = z.strictObject({ url: z.string(), expiresAt: timestamp })
