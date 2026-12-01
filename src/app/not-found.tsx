import type { Metadata } from 'next'
import Link from 'next/link'
import { Logo } from '@/components/logo'

export const metadata: Metadata = { title: 'Halaman tidak ditemukan · Bluecore' }

export default function NotFound() {
  return (
    <main className="home-shell">
      <section className="home-card" aria-labelledby="not-found-title">
        <Logo />
        <p className="home-overline">HALAMAN TIDAK DITEMUKAN</p>
        <h1 id="not-found-title">Halaman ini tidak tersedia.</h1>
        <p className="home-note">Alamat ini tidak ada atau berada di luar akses Anda.</p>
        <Link className="home-link" href="/">
          Kembali ke beranda
        </Link>
      </section>
    </main>
  )
}
