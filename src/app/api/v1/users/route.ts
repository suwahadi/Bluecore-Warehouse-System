import { userEnvelope, userList } from '@/server/api-responses'
import { createUserBody, listUsersQuery } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { createUser, listUsers } from '@/server/services/user-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'user.read' },
  doc: {
    tag: 'Pengguna',
    summary: 'Daftar akun',
    description: 'Superadmin melihat semua akun. Admin hanya melihat akun produsennya sendiri. Cari nama, username, atau email. Urut nama. Halaman berikutnya memakai nextCursor.',
    success: { status: 200, schema: userList },
  },
  query: listUsersQuery,
  handler: async ({ ctx, query }) => json(await listUsers(ctx, query)),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Menambah akun dengan password sementara',
    description:
      'Superadmin menambah Superadmin atau Admin. Admin menambah Staf untuk produsennya sendiri dan producerId diisi otomatis. Admin dan Staf wajib terikat produsen aktif. Pemilik akun wajib mengganti password saat login pertama.',
    success: { status: 201, schema: userEnvelope },
    errors: ['OUT_OF_SCOPE', 'DUPLICATE'],
    stepUp: 'target-superadmin',
  },
  body: createUserBody,
  handler: async ({ ctx, body, meta }) => json({ user: await createUser(ctx, body, meta) }, 201),
})
