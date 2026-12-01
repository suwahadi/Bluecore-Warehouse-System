import { userDetail, userEnvelope } from '@/server/api-responses'
import { updateUserBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { getUserDetail, updateUser } from '@/server/services/user-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'user.read' },
  doc: {
    tag: 'Pengguna',
    summary: 'Detail akun',
    description: 'Data akun, sesi aktif, dan 20 kejadian audit terakhir yang terkait. Akun di luar cakupan dijawab NOT_FOUND.',
    success: { status: 200, schema: userDetail },
  },
  handler: async ({ ctx, params }) => json(await getUserDetail(ctx, pathId(params))),
})

export const PATCH = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Mengubah nama, username, email, nomor HP, atau stasiun bawaan',
    description: 'Nomor HP diawali 08 atau 62 dan disimpan dalam bentuk 62. Kirim null untuk mengosongkan email atau nomor HP. Stasiun bawaan hanya untuk Staf dan harus milik produsen yang sama.',
    success: { status: 200, schema: userEnvelope },
    errors: ['OUT_OF_SCOPE', 'VERSION_CONFLICT', 'DUPLICATE'],
  },
  body: updateUserBody,
  handler: async ({ ctx, body, params, meta }) => json({ user: await updateUser(ctx, pathId(params), body, meta) }),
})
