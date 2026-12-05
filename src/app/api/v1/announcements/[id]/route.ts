import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { deleteAnnouncement } from '@/server/services/announcement-service'

export const DELETE = defineRoute({
  access: { kind: 'permission', permission: 'announcement.write' },
  doc: { tag: 'Pengumuman', summary: 'Menghapus pengumuman sendiri', description: 'Hanya pembuat yang bisa menghapus. Pengumuman orang lain atau yang sudah dihapus dijawab NOT_FOUND.', success: { status: 204 }, errors: ['NOT_FOUND'] },
  handler: async ({ ctx, params, meta }) => {
    await deleteAnnouncement(ctx, pathId(params), meta)
    return json(null, 204)
  },
})
