import Link from 'next/link'
import { AlarmClock, ArrowRight, CalendarDays, PackageCheck } from 'lucide-react'
import type { AuthContext } from '@/server/sessions'

const dateValue = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' })
const dateLabel = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function StaffHome({ session, packable, now }: { session: AuthContext; packable: number; now: Date }) {
  const station = session.stationCode ? `Stasiun ${session.stationCode.replace(/^ST-/, '')}` : 'Akun ini belum punya stasiun packing aktif. Minta Admin mengatur stasiun di Akun & Stasiun, lalu masuk lagi.'
  return (
    <div className="staff-home-main">
      <div className="page-heading">
        <div>
          {session.producer && <div className="eyebrow">{session.producer.name.toUpperCase()}</div>}
          <h1>{`Hai, ${session.name}!`}</h1>
          <p>{station}</p>
        </div>
        <div className="heading-actions">
          <div className="staff-home-date">
            <CalendarDays size={16} aria-hidden="true" />
            <time dateTime={dateValue.format(now)}>{dateLabel.format(now)}</time>
          </div>
        </div>
      </div>
      <aside className="staff-home-announcement" aria-label="Pengumuman">
        <AlarmClock className="staff-home-announcement-icon" aria-hidden="true" />
        <div className="staff-home-announcement-copy">
          <strong className="staff-home-announcement-title">Pengumuman</strong>
          <p className="staff-home-announcement-text">Belum ada pengumuman baru.</p>
        </div>
      </aside>
      <div className="staff-home-choices">
        <nav className="staff-bento is-single" aria-label="Pilih pekerjaan">
          <Link href="/packing" className="is-pack">
            <span className="staff-bento-icon" aria-hidden="true">
              <PackageCheck size={56} />
            </span>
            <strong>Packing</strong>
            <span className="staff-bento-count">
              <b>{packable.toLocaleString('id-ID')}</b> kardus siap dipacking
            </span>
            <span className="staff-bento-go" aria-hidden="true">
              Mulai Packing
              <ArrowRight size={20} />
            </span>
          </Link>
        </nav>
      </div>
    </div>
  )
}
