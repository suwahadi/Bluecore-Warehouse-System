export const ROLES = ['superadmin', 'admin', 'staff'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  staff: 'Staf',
}

export const ROLE_DESCRIPTION: Record<Role, string> = {
  superadmin: 'Bluecore. Melihat stok semua produsen tanpa mengubah, mengelola akun admin dan superadmin.',
  admin: 'Produsen. Melihat dan mengubah data serta stok produsennya sendiri, menyetujui perubahan, mengelola staf.',
  staff: 'Produsen. Picking, Checking, dan Packing untuk produsennya sendiri.',
}

export const roleNeedsProducer = (role: Role): boolean => role !== 'superadmin'

export const isRole = (value: unknown): value is Role => typeof value === 'string' && (ROLES as readonly string[]).includes(value)
