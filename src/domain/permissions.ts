import type { Role } from './roles'

type PermissionDefinition = {
  label: string
  phase: number
  roles: readonly Role[]
  stepUp: boolean
}

const SUPERADMIN = ['superadmin'] as const
const ADMIN = ['admin'] as const
const MANAGERS = ['superadmin', 'admin'] as const
const FLOOR = ['admin', 'staff'] as const

export const PERMISSIONS = {
  'user.read': { label: 'Melihat akun dalam cakupan kelola', phase: 1, roles: MANAGERS, stepUp: false },
  'user.manage': { label: 'Menambah dan mengubah akun, password, peran, dan status', phase: 1, roles: MANAGERS, stepUp: false },
  'producer.read': { label: 'Melihat daftar produsen', phase: 1, roles: SUPERADMIN, stepUp: false },
  'producer.manage': { label: 'Menambah dan mengubah produsen', phase: 1, roles: SUPERADMIN, stepUp: false },
  'station.read': { label: 'Melihat stasiun packing produsen sendiri', phase: 1, roles: ADMIN, stepUp: false },
  'station.manage': { label: 'Menambah dan mengubah stasiun packing produsen sendiri', phase: 1, roles: ADMIN, stepUp: false },
  'session.manage': { label: 'Melihat dan mencabut sesi akun dalam cakupan kelola', phase: 1, roles: MANAGERS, stepUp: false },
  'audit.read': { label: 'Melihat dan mengekspor log audit', phase: 1, roles: SUPERADMIN, stepUp: false },
  'role.read': { label: 'Melihat peran dan izin', phase: 1, roles: MANAGERS, stepUp: false },
  'home.view': { label: 'Beranda', phase: 2, roles: ['superadmin', 'admin', 'staff'], stepUp: false },
  'floor.picking': { label: 'Picking', phase: 2, roles: FLOOR, stepUp: false },
  'floor.checking': { label: 'Checking', phase: 2, roles: FLOOR, stepUp: false },
  'floor.packing': { label: 'Packing', phase: 1, roles: FLOOR, stepUp: false },
  'monitor.view': { label: 'Monitor layar jauh', phase: 2, roles: ADMIN, stepUp: false },
  'stock.read': { label: 'Melihat stok. Superadmin melihat semua produsen tanpa mengubah', phase: 2, roles: MANAGERS, stepUp: false },
  'stock.manage': { label: 'Mengubah data dan stok produsen sendiri', phase: 2, roles: ADMIN, stepUp: false },
  'operations.manage': { label: 'Operasional gudang dan tray', phase: 2, roles: ADMIN, stepUp: false },
  'purchase.read': { label: 'Melihat PO', phase: 1, roles: MANAGERS, stepUp: false },
  'purchase.manage': { label: 'Membuat, mengubah, dan menghapus PO', phase: 1, roles: SUPERADMIN, stepUp: false },
  'production.manage': { label: 'Mengisi tanggal produksi dan mencetak label kardus', phase: 1, roles: ADMIN, stepUp: false },
  'resi.manage': { label: 'Data resi dan validasi kurir', phase: 2, roles: ADMIN, stepUp: false },
  'video.read': { label: 'Mencari dan memutar arsip video', phase: 1, roles: MANAGERS, stepUp: false },
  'video.hold': { label: 'Menandai rekaman dengan Legal hold. Tanda Superadmin hanya dilepas Superadmin', phase: 1, roles: MANAGERS, stepUp: false },
  'report.read': { label: 'Laporan tim dan ekspor', phase: 2, roles: ADMIN, stepUp: false },
  'sop.read': { label: 'Panduan SOP', phase: 2, roles: MANAGERS, stepUp: false },
  'approval.manage': { label: 'Menyetujui perubahan dan override kiosk dengan PIN override', phase: 2, roles: ADMIN, stepUp: false },
  'data.manage': { label: 'Menghubungkan sumber data sistem', phase: 1, roles: SUPERADMIN, stepUp: false },
  'reprint.decide': { label: 'Menyetujui atau menolak cetak ulang label dan surat jalan dari Admin produsen', phase: 1, roles: SUPERADMIN, stepUp: false },
  'shipping.read': { label: 'Melihat surat jalan. Superadmin melihat semua produsen tanpa mengubah', phase: 1, roles: MANAGERS, stepUp: false },
  'shipping.manage': { label: 'Mencetak, memvalidasi, dan membatalkan surat jalan produsen sendiri', phase: 1, roles: ADMIN, stepUp: false },
  'shipping.sender': { label: 'Mengubah data pengirim surat jalan. Admin hanya produsen sendiri', phase: 1, roles: MANAGERS, stepUp: false },
  'shipping.recipient': { label: 'Mengubah data penerima surat jalan', phase: 1, roles: SUPERADMIN, stepUp: false },
  'announcement.write': { label: 'Menulis pengumuman: Superadmin untuk Admin dan boleh menghapus pengumuman siapa pun, Admin untuk Staf produsennya', phase: 1, roles: MANAGERS, stepUp: false },
} as const satisfies Record<string, PermissionDefinition>

export type Permission = keyof typeof PERMISSIONS

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[]

export const isPermission = (value: unknown): value is Permission => typeof value === 'string' && Object.hasOwn(PERMISSIONS, value)

export const permissionsFor = (role: Role): Permission[] =>
  PERMISSION_KEYS.filter(key => (PERMISSIONS[key].roles as readonly Role[]).includes(role))

export const roleHas = (role: Role, permission: string): boolean =>
  isPermission(permission) && (PERMISSIONS[permission].roles as readonly Role[]).includes(role)

export const permissionNeedsStepUp = (permission: Permission): boolean => PERMISSIONS[permission].stepUp
