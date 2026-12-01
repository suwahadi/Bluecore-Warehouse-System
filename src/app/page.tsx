import { redirect } from 'next/navigation'
import { navFor } from '@/components/workspace/nav'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { ROLE_LABEL } from '@/domain/roles'
import { currentSession } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { StaffShell } from '@/components/staff/staff-shell'
import { packableCount } from '@/server/services/packing-service'
import { AdminRequests } from '@/components/workspace/admin-requests'
import { pendingReprints } from '@/server/services/reprint-service'
import { StaffHome } from './staff-home'

function SessionFacts({ session }: { session: AuthContext }) {
  return (
    <>
      <p className="home-overline">ANDA SUDAH MASUK</p>
      <h1 id="home-title">{session.name}</h1>
      <dl className="home-facts">
        <div>
          <dt>Username</dt>
          <dd>
            <code>{session.username}</code>
          </dd>
        </div>
        <div>
          <dt>Peran</dt>
          <dd>{ROLE_LABEL[session.role]}</dd>
        </div>
        <div>
          <dt>Produsen</dt>
          <dd>{session.producer?.name ?? 'Bluecore, semua produsen'}</dd>
        </div>
      </dl>
      <p className="home-note">Beranda dan modul kerja sedang disiapkan. Untuk sementara halaman ini hanya menampilkan sesi Anda.</p>
    </>
  )
}

export default async function HomePage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (session.role === 'staff') {
    return (
      <StaffShell session={session} activeHref="/">
        <StaffHome session={session} packable={await packableCount(session)} now={new Date()} />
      </StaffShell>
    )
  }
  const title = navFor(session.role, session.permissions)[0]?.items[0]?.label ?? 'Beranda'
  return (
    <WorkspaceShell session={session} activeHref="/" title={title}>
      <section className="home-card home-card-workspace" aria-labelledby="home-title">
        {session.role === 'superadmin' && <AdminRequests items={await pendingReprints(session, 'menunggu')} />}
        <SessionFacts session={session} />
      </section>
    </WorkspaceShell>
  )
}
