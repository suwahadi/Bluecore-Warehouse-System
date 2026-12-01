import { PERMISSION_KEYS, PERMISSIONS } from '@/domain/permissions'
import { ROLE_DESCRIPTION, ROLE_LABEL, ROLES, roleNeedsProducer } from '@/domain/roles'
import { roleMatrix } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'role.read' },
  doc: { tag: 'Peran', summary: 'Peran dan izin', success: { status: 200, schema: roleMatrix } },
  handler: async () =>
    json({
      roles: ROLES.map(role => ({ role, label: ROLE_LABEL[role], description: ROLE_DESCRIPTION[role], needsProducer: roleNeedsProducer(role) })),
      permissions: PERMISSION_KEYS.map(key => ({
        key,
        label: PERMISSIONS[key].label,
        phase: PERMISSIONS[key].phase,
        stepUp: PERMISSIONS[key].stepUp,
        roles: PERMISSIONS[key].roles,
      })),
    }),
})
