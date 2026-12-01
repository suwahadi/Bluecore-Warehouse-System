import Link from 'next/link'
import { AppError } from '@/domain/errors'
import type { AuthContext } from '@/server/sessions'
import { stationOverview } from '@/server/services/packing-service'
import { PackingStation } from './station'
import './packing.css'
import './packing-adjust.css'

export async function StationPage({ session }: { session: AuthContext }) {
  const overview = await stationOverview(session).catch((error: unknown) => {
    if (error instanceof AppError) return error.message
    throw error
  })
  if (typeof overview === 'string') {
    return (
      <main className="kiosk kiosk-v1 obk-kiosk">
        <div className="obk-idle">
          <p className="form-error" role="alert">
            {overview}
          </p>
          <Link className="staff-kiosk-home" href="/">
            Beranda
          </Link>
        </div>
      </main>
    )
  }
  return <PackingStation packer={session.name} producer={session.producer?.name ?? ''} station={overview.station} initial={overview} />
}
