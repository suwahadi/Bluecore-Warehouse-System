'use client'

export const BRAND_LOGO = { dark: '/brand/mpi-logo.webp', light: '/brand/mpi-logo-light.webp' } as const

export function Logo({ light = false, label = 'PACKING WORKSPACE' }: { light?: boolean; label?: string }) {
  return (
    <div className={`brand brand-mpi ${light ? 'brand-light' : ''}`}>
      <img className="brand-logo" src={light ? BRAND_LOGO.light : BRAND_LOGO.dark} alt="PT Media Periklanan Indonesia" width={720} height={417} />
      <small>{`BLUECORE · ${label}`}</small>
    </div>
  )
}
