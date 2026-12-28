import { bigint, boolean, char, date, datetime, index, int, json, mysqlEnum, mysqlTable, primaryKey, text, uniqueIndex, varchar } from 'drizzle-orm/mysql-core'
import { ACCOUNT_STATUSES } from '../../domain/account'
import { ROLES } from '../../domain/roles'
import { RECORDING_CONTAINERS, type RecordingData, type RecordingMarker } from '../../domain/packing/recording'
import type { Lot } from '../../domain/po/lots'
import type { JobSnapshot } from '../../domain/po/status'
import type { ShipmentSheet } from '../../domain/shipping/sheet'
import type { StoredOrder } from '../../domain/sources/types'
import { CARTON_BOXES } from '../../domain/sources/boxes'
import { SOURCE_KINDS } from '../../domain/sources/versions'

const id = (name: string) => char(name, { length: 36 })
const timestamp = (name: string) => datetime(name, { mode: 'date', fsp: 3 })
const activeStatus = (name: string) => mysqlEnum(name, ['active', 'inactive']).notNull().default('active')
const cartonBox = (name: string) => mysqlEnum(name, CARTON_BOXES)

export const producers = mysqlTable(
  'producers',
  {
    id: id('id').primaryKey(),
    code: varchar('code', { length: 8 }).notNull(),
    name: varchar('name', { length: 80 }).notNull(),
    manufacturerNo: int('manufacturer_no'),
    labelName: varchar('label_name', { length: 60 }),
    sjName: varchar('sj_name', { length: 80 }),
    sjAddress: varchar('sj_address', { length: 200 }),
    sjPhone: varchar('sj_phone', { length: 40 }),
    status: activeStatus('status'),
    version: int('version').notNull().default(1),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  table => [uniqueIndex('producers_code_unique').on(table.code), uniqueIndex('producers_manufacturer_no_unique').on(table.manufacturerNo)],
)

export const stations = mysqlTable(
  'stations',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    code: varchar('code', { length: 5 }).notNull(),
    name: varchar('name', { length: 40 }).notNull(),
    status: activeStatus('status'),
    version: int('version').notNull().default(1),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  table => [uniqueIndex('stations_producer_code_unique').on(table.producerId, table.code)],
)

export const users = mysqlTable(
  'users',
  {
    id: id('id').primaryKey(),
    name: varchar('name', { length: 80 }).notNull(),
    username: varchar('username', { length: 32 }).notNull(),
    email: varchar('email', { length: 254 }),
    phone: varchar('phone', { length: 15 }),
    role: mysqlEnum('role', ROLES).notNull(),
    producerId: id('producer_id').references(() => producers.id),
    status: mysqlEnum('status', ACCOUNT_STATUSES).notNull().default('active'),
    defaultStationId: id('default_station_id').references(() => stations.id),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    passwordChangedAt: timestamp('password_changed_at').notNull(),
    lastLoginAt: timestamp('last_login_at'),
    version: int('version').notNull().default(1),
    createdAt: timestamp('created_at').notNull(),
    createdBy: id('created_by'),
    updatedAt: timestamp('updated_at').notNull(),
    updatedBy: id('updated_by'),
  },
  table => [
    uniqueIndex('users_username_unique').on(table.username),
    uniqueIndex('users_email_unique').on(table.email),
    uniqueIndex('users_phone_unique').on(table.phone),
    index('users_role_status_idx').on(table.role, table.status),
    index('users_producer_role_idx').on(table.producerId, table.role, table.status),
  ],
)

export const sessions = mysqlTable(
  'sessions',
  {
    id: id('id').primaryKey(),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    userId: id('user_id')
      .notNull()
      .references(() => users.id),
    role: mysqlEnum('role', ROLES).notNull(),
    stationId: id('station_id').references(() => stations.id),
    createdAt: timestamp('created_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').notNull(),
    idleExpiresAt: timestamp('idle_expires_at').notNull(),
    absoluteExpiresAt: timestamp('absolute_expires_at').notNull(),
    stepUpUntil: timestamp('step_up_until'),
    revokedAt: timestamp('revoked_at'),
    revokedReason: varchar('revoked_reason', { length: 200 }),
    ip: varchar('ip', { length: 45 }).notNull(),
    userAgent: varchar('user_agent', { length: 255 }).notNull(),
  },
  table => [uniqueIndex('sessions_token_hash_unique').on(table.tokenHash), index('sessions_user_idx').on(table.userId)],
)

export const auditEvents = mysqlTable(
  'audit_events',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    occurredAt: timestamp('occurred_at').notNull(),
    action: varchar('action', { length: 64 }).notNull(),
    outcome: mysqlEnum('outcome', ['success', 'denied', 'failed']).notNull(),
    actorUserId: id('actor_user_id'),
    actorSessionId: id('actor_session_id'),
    targetType: varchar('target_type', { length: 32 }),
    targetId: varchar('target_id', { length: 64 }),
    reason: text('reason'),
    before: json('before'),
    after: json('after'),
    ip: varchar('ip', { length: 45 }),
    userAgent: varchar('user_agent', { length: 255 }),
    requestId: char('request_id', { length: 36 }),
  },
  table => [
    index('audit_occurred_idx').on(table.occurredAt),
    index('audit_actor_idx').on(table.actorUserId, table.occurredAt),
    index('audit_target_idx').on(table.targetType, table.targetId, table.occurredAt),
    index('audit_action_idx').on(table.action, table.occurredAt),
  ],
)

export const rateLimits = mysqlTable('rate_limits', {
  bucketKey: varchar('bucket_key', { length: 160 }).primaryKey(),
  windowStart: timestamp('window_start').notNull(),
  count: int('count').notNull(),
})

export const dataSourceVersions = mysqlTable(
  'data_source_versions',
  {
    id: id('id').primaryKey(),
    source: mysqlEnum('source', SOURCE_KINDS).notNull(),
    n: int('n').notNull(),
    origin: mysqlEnum('origin', ['impor', 'aplikasi', 'pulihkan']).notNull(),
    label: varchar('label', { length: 160 }).notNull(),
    note: varchar('note', { length: 200 }),
    summary: varchar('summary', { length: 200 }).notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    content: json('content').notNull(),
    createdBy: id('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').notNull(),
  },
  table => [uniqueIndex('data_source_versions_source_n_unique').on(table.source, table.n)],
)

export const dataSourceActive = mysqlTable('data_source_active', {
  source: mysqlEnum('source', SOURCE_KINDS).primaryKey(),
  versionId: id('version_id').references(() => dataSourceVersions.id),
  updatedAt: timestamp('updated_at').notNull(),
})

export const dataImports = mysqlTable(
  'data_imports',
  {
    id: id('id').primaryKey(),
    source: mysqlEnum('source', SOURCE_KINDS).notNull(),
    label: varchar('label', { length: 160 }).notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    content: json('content').notNull(),
    review: json('review').notNull(),
    baseVersionId: id('base_version_id'),
    createdBy: id('created_by')
      .notNull()
      .references(() => users.id),
    expiresAt: timestamp('expires_at').notNull(),
  },
  table => [index('data_imports_expires_idx').on(table.expiresAt)],
)

export const products = mysqlTable('products', {
  ean13: char('ean13', { length: 13 }).primaryKey(),
  code: varchar('code', { length: 6 }),
  name: varchar('name', { length: 200 }).notNull(),
  size: varchar('size', { length: 100 }).notNull(),
  producerName: varchar('producer_name', { length: 100 }).notNull(),
  cartonPackage: varchar('carton_package', { length: 200 }),
  perBox: int('per_box'),
  box: cartonBox('box'),
})

export const productCodes = mysqlTable('product_codes', {
  code: varchar('code', { length: 6 }).primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
})

export const manufacturers = mysqlTable('manufacturers', {
  m: int('m').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
})

export const cartonStandards = mysqlTable('carton_standards', {
  position: int('position').primaryKey(),
  package: varchar('package', { length: 200 }).notNull(),
  size: varchar('size', { length: 100 }).notNull(),
  perBox: int('per_box').notNull(),
  box: cartonBox('box').notNull(),
  status: varchar('status', { length: 100 }).notNull(),
  users: json('users').notNull(),
  codes: json('codes').notNull(),
  layout: varchar('layout', { length: 255 }).notNull(),
  layer: varchar('layer', { length: 255 }).notNull(),
  partitionNote: varchar('partition_note', { length: 255 }).notNull(),
  weightGrams: int('weight_grams'),
})

export const purchaseOrders = mysqlTable(
  'purchase_orders',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    number: varchar('number', { length: 100 }).notNull(),
    position: int('position').notNull(),
    no: int('no').notNull(),
    planned: varchar('planned', { length: 10 }).notNull(),
    issued: varchar('issued', { length: 10 }).notNull(),
    deadline: varchar('deadline', { length: 10 }).notNull(),
    product: varchar('product', { length: 200 }).notNull(),
    variant: varchar('variant', { length: 100 }).notNull(),
    sku: varchar('sku', { length: 100 }).notNull(),
    qty: int('qty').notNull(),
    origin: mysqlEnum('origin', ['file', 'aplikasi']).notNull(),
    filePerBox: int('file_per_box'),
    fileBox: varchar('file_box', { length: 100 }).notNull(),
    ean13: char('ean13', { length: 13 }),
    productCode: varchar('product_code', { length: 6 }),
    perBox: int('per_box'),
    box: cartonBox('box'),
    cartonWeightGrams: int('carton_weight_grams'),
    issues: json('issues').$type<string[]>().notNull(),
    issue: int('issue').notNull().default(1),
    updatedAt: timestamp('updated_at').notNull(),
  },
  table => [uniqueIndex('purchase_orders_producer_number_unique').on(table.producerId, table.number), index('purchase_orders_ean_idx').on(table.ean13)],
)

export const productionJobs = mysqlTable(
  'production_jobs',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    number: varchar('number', { length: 100 }).notNull(),
    snapshot: json('snapshot').$type<JobSnapshot>().notNull(),
    lots: json('lots').$type<Lot[]>().notNull(),
    issue: int('issue').notNull().default(1),
    active: boolean('active').default(true),
    labelYear: int('label_year'),
    labelBatch: int('label_batch'),
    labelSuffix: int('label_suffix'),
    version: int('version').notNull().default(1),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    updatedBy: id('updated_by')
      .notNull()
      .references(() => users.id),
  },
  table => [uniqueIndex('production_jobs_producer_number_active_unique').on(table.producerId, table.number, table.active)],
)

export const poClosures = mysqlTable(
  'po_closures',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    number: varchar('number', { length: 100 }).notNull(),
    numberKey: varchar('number_key', { length: 120 }).notNull(),
    issue: int('issue').notNull(),
    kind: mysqlEnum('kind', ['reject', 'hapus']).notNull(),
    order: json('order').$type<StoredOrder>().notNull(),
    productCode: varchar('product_code', { length: 6 }),
    perBox: int('per_box'),
    box: cartonBox('box'),
    total: int('total').notNull(),
    jobId: id('job_id').references(() => productionJobs.id),
    reason: varchar('reason', { length: 300 }),
    closedBy: id('closed_by')
      .notNull()
      .references(() => users.id),
    closedAt: timestamp('closed_at').notNull(),
    restoredAt: timestamp('restored_at'),
  },
  table => [index('po_closures_number_idx').on(table.producerId, table.numberKey), index('po_closures_job_idx').on(table.jobId)],
)

export const cartons = mysqlTable(
  'cartons',
  {
    id: id('id').primaryKey(),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    index: int('carton_index').notNull(),
    code: varchar('code', { length: 20 }).notNull(),
    barcode: char('barcode', { length: 14 }),
    status: mysqlEnum('status', ['siap', 'packing', 'selesai', 'terkirim', 'ditarik']).notNull().default('siap'),
    createdAt: timestamp('created_at').notNull(),
    packingBy: id('packing_by').references(() => users.id),
    packingStation: varchar('packing_station', { length: 20 }),
    packingOpenId: id('packing_open_id'),
    packingOpenedAt: timestamp('packing_opened_at'),
    packingSeenAt: timestamp('packing_seen_at'),
    packingLabel: varchar('packing_label', { length: 20 }),
    closedBy: id('closed_by').references(() => users.id),
    closedStation: varchar('closed_station', { length: 20 }),
    closedAt: timestamp('closed_at'),
    weightGrams: int('weight_grams'),
    weightLabelGrams: int('weight_label_grams'),
    weightCheck: mysqlEnum('weight_check', ['sesuai', 'menyimpang', 'manual']),
    weightConfirmedAt: timestamp('weight_confirmed_at'),
    scanned: int('scanned'),
    wrongScans: int('wrong_scans'),
    typedInputs: int('typed_inputs'),
    recording: json('recording').$type<RecordingData>(),
    shipmentId: id('shipment_id').references(() => shipments.id),
  },
  table => [uniqueIndex('cartons_job_index_unique').on(table.jobId, table.index), uniqueIndex('cartons_code_unique').on(table.code), uniqueIndex('cartons_barcode_unique').on(table.barcode), index('cartons_shipment_idx').on(table.shipmentId)],
)

export const cartonPrints = mysqlTable(
  'carton_prints',
  {
    id: id('id').primaryKey(),
    cartonId: id('carton_id')
      .notNull()
      .references(() => cartons.id),
    runId: id('run_id').notNull(),
    printedAt: timestamp('printed_at').notNull(),
    printedBy: id('printed_by')
      .notNull()
      .references(() => users.id),
    reason: varchar('reason', { length: 200 }),
    barcode: char('barcode', { length: 14 }),
    weightGrams: int('weight_grams'),
  },
  table => [index('carton_prints_run_idx').on(table.runId), index('carton_prints_barcode_idx').on(table.barcode)],
)

export const packingHolds = mysqlTable(
  'packing_holds',
  {
    id: id('id').primaryKey(),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    bn: varchar('bn', { length: 40 }).notNull(),
    qty: int('qty').notNull(),
    reason: varchar('reason', { length: 200 }).notNull(),
    by: id('by')
      .notNull()
      .references(() => users.id),
    at: timestamp('at').notNull(),
  },
  table => [index('packing_holds_job_idx').on(table.jobId)],
)

export const packingCancellations = mysqlTable(
  'packing_cancellations',
  {
    id: id('id').primaryKey(),
    cartonId: id('carton_id')
      .notNull()
      .references(() => cartons.id),
    cancelledBy: id('cancelled_by')
      .notNull()
      .references(() => users.id),
    cancelledAt: timestamp('cancelled_at').notNull(),
    reason: varchar('reason', { length: 300 }).notNull(),
    recording: json('recording').$type<RecordingData>(),
  },
  table => [index('packing_cancellations_carton_idx').on(table.cartonId)],
)

export const recordings = mysqlTable(
  'recordings',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    cartonId: id('carton_id')
      .notNull()
      .references(() => cartons.id),
    packedBy: id('packed_by').references(() => users.id),
    station: varchar('station', { length: 20 }),
    startedAt: timestamp('started_at').notNull(),
    endedAt: timestamp('ended_at').notNull(),
    durationMs: int('duration_ms').notNull(),
    bytes: bigint('bytes', { mode: 'number', unsigned: true }).notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    container: mysqlEnum('container', RECORDING_CONTAINERS).notNull().default('webm'),
    path: varchar('path', { length: 200 }),
    audio: boolean('audio').notNull(),
    deviceName: varchar('device_name', { length: 60 }).notNull(),
    typedInputs: int('typed_inputs'),
    wrongScans: int('wrong_scans'),
    scanned: int('scanned'),
    weightGrams: int('weight_grams'),
    weightCheck: mysqlEnum('weight_check', ['sesuai', 'menyimpang', 'manual']),
    markers: json('markers').$type<RecordingMarker[]>().notNull(),
    storageKey: varchar('storage_key', { length: 200 }),
    uploadedAt: timestamp('uploaded_at'),
    uploadedBy: id('uploaded_by').references(() => users.id),
    heldAt: timestamp('held_at'),
    heldBy: id('held_by').references(() => users.id),
    heldRole: mysqlEnum('held_role', ['superadmin', 'admin']),
    purgedAt: timestamp('purged_at'),
    cancellationId: id('cancellation_id').references(() => packingCancellations.id),
  },
  table => [
    index('recordings_producer_started_idx').on(table.producerId, table.startedAt),
    index('recordings_station_idx').on(table.producerId, table.station),
    index('recordings_packer_idx').on(table.packedBy),
    index('recordings_carton_idx').on(table.cartonId),
    index('recordings_pending_idx').on(table.producerId, table.storageKey, table.startedAt),
  ],
)

export const reprintRequests = mysqlTable(
  'reprint_requests',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    kind: mysqlEnum('kind', ['label', 'batch', 'sj']).notNull(),
    cartonIndex: int('carton_index'),
    cartonIndexes: json('carton_indexes').$type<number[]>(),
    usedIndexes: json('used_indexes').$type<number[]>(),
    pendingIndexes: json('pending_indexes').$type<number[]>(),
    label: varchar('label', { length: 160 }).notNull(),
    reason: varchar('reason', { length: 200 }).notNull(),
    requestedBy: id('requested_by')
      .notNull()
      .references(() => users.id),
    requestedAt: timestamp('requested_at').notNull(),
    status: mysqlEnum('status', ['menunggu', 'disetujui', 'ditolak', 'sebagian', 'dipakai', 'batal']).notNull().default('menunggu'),
    decidedBy: id('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at'),
    decisionNote: varchar('decision_note', { length: 200 }),
    usedAt: timestamp('used_at'),
    shipmentId: id('shipment_id').references(() => shipments.id),
    version: int('version').notNull().default(1),
  },
  table => [index('reprint_requests_job_idx').on(table.jobId), index('reprint_requests_status_idx').on(table.status), index('reprint_requests_shipment_idx').on(table.shipmentId)],
)

export const batchLabelPrints = mysqlTable(
  'batch_label_prints',
  {
    id: id('id').primaryKey(),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    size: mysqlEnum('size', ['kecil', 'besar']).notNull(),
    sheet: mysqlEnum('sheet', ['a3', 'tj']).notNull().default('a3'),
    printedAt: timestamp('printed_at').notNull(),
    printedBy: id('printed_by')
      .notNull()
      .references(() => users.id),
    reprintRequestId: id('reprint_request_id'),
  },
  table => [index('batch_label_prints_job_idx').on(table.jobId)],
)

export const cartonLacks = mysqlTable(
  'carton_lacks',
  {
    id: id('id').primaryKey(),
    cartonId: id('carton_id')
      .notNull()
      .references(() => cartons.id),
    qty: int('qty').notNull(),
    scanned: int('scanned').notNull(),
    by: id('by')
      .notNull()
      .references(() => users.id),
    at: timestamp('at').notNull(),
  },
  table => [index('carton_lacks_carton_idx').on(table.cartonId)],
)

export const appSettings = mysqlTable('app_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: json('value').$type<unknown>().notNull(),
  version: int('version').notNull().default(1),
  updatedAt: timestamp('updated_at').notNull(),
  updatedBy: id('updated_by')
    .notNull()
    .references(() => users.id),
})

export const shipments = mysqlTable(
  'shipments',
  {
    id: id('id').primaryKey(),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
    number: varchar('number', { length: 40 }).notNull(),
    period: char('period', { length: 7 }).notNull(),
    seq: int('seq').notNull(),
    batch: varchar('batch', { length: 60 }),
    status: mysqlEnum('status', ['siap_jalan', 'terkirim', 'batal']).notNull().default('siap_jalan'),
    sheet: json('sheet').$type<ShipmentSheet>().notNull(),
    note: varchar('note', { length: 300 }),
    printedAt: timestamp('printed_at').notNull(),
    printedBy: id('printed_by')
      .notNull()
      .references(() => users.id),
    deliveredAt: timestamp('delivered_at'),
    deliveredBy: id('delivered_by').references(() => users.id),
    deliveredNote: varchar('delivered_note', { length: 300 }),
    validationNo: int('validation_no').notNull().default(0),
    cancelledAt: timestamp('cancelled_at'),
    cancelledBy: id('cancelled_by').references(() => users.id),
    cancelReason: varchar('cancel_reason', { length: 300 }),
    version: int('version').notNull().default(1),
  },
  table => [
    uniqueIndex('shipments_number_unique').on(table.number),
    uniqueIndex('shipments_producer_period_seq_unique').on(table.producerId, table.period, table.seq),
    index('shipments_producer_status_idx').on(table.producerId, table.status),
  ],
)

export const shipmentCartons = mysqlTable(
  'shipment_cartons',
  {
    shipmentId: id('shipment_id')
      .notNull()
      .references(() => shipments.id),
    cartonId: id('carton_id')
      .notNull()
      .references(() => cartons.id),
    jobId: id('job_id')
      .notNull()
      .references(() => productionJobs.id),
    cartonIndex: int('carton_index').notNull(),
    state: mysqlEnum('state', ['dicetak', 'diterima', 'tidak_ikut']).notNull().default('dicetak'),
  },
  table => [primaryKey({ columns: [table.shipmentId, table.cartonId] }), index('shipment_cartons_carton_idx').on(table.cartonId)],
)

export const shipmentFiles = mysqlTable(
  'shipment_files',
  {
    id: id('id').primaryKey(),
    shipmentId: id('shipment_id')
      .notNull()
      .references(() => shipments.id),
    validationNo: int('validation_no').notNull(),
    storedPath: varchar('stored_path', { length: 200 }).notNull(),
    originalName: varchar('original_name', { length: 200 }).notNull(),
    mime: varchar('mime', { length: 40 }).notNull(),
    size: int('size').notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    uploadedBy: id('uploaded_by')
      .notNull()
      .references(() => users.id),
    uploadedAt: timestamp('uploaded_at').notNull(),
  },
  table => [index('shipment_files_shipment_idx').on(table.shipmentId)],
)

export const announcements = mysqlTable(
  'announcements',
  {
    id: id('id').primaryKey(),
    audience: mysqlEnum('audience', ['admin', 'staff']).notNull(),
    text: varchar('text', { length: 300 }).notNull(),
    until: date('until', { mode: 'string' }).notNull(),
    createdBy: id('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').notNull(),
    deletedBy: id('deleted_by').references(() => users.id),
    deletedAt: timestamp('deleted_at'),
  },
  table => [index('announcements_created_by_idx').on(table.createdBy)],
)

export const announcementProducers = mysqlTable(
  'announcement_producers',
  {
    announcementId: id('announcement_id')
      .notNull()
      .references(() => announcements.id),
    producerId: id('producer_id')
      .notNull()
      .references(() => producers.id),
  },
  table => [primaryKey({ columns: [table.announcementId, table.producerId] }), index('announcement_producers_producer_idx').on(table.producerId)],
)

export const APP_TABLES = [
  'producers',
  'stations',
  'users',
  'sessions',
  'rate_limits',
  'data_source_versions',
  'data_source_active',
  'data_imports',
  'products',
  'product_codes',
  'manufacturers',
  'carton_standards',
  'purchase_orders',
  'production_jobs',
  'po_closures',
  'cartons',
  'carton_prints',
  'packing_holds',
  'carton_lacks',
  'batch_label_prints',
  'reprint_requests',
  'packing_cancellations',
  'recordings',
  'app_settings',
  'shipments',
  'shipment_cartons',
  'shipment_files',
  'announcements',
  'announcement_producers',
] as const
export const APPEND_ONLY_TABLES = ['audit_events'] as const
