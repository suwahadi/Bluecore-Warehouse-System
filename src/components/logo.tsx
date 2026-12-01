import { Box } from 'lucide-react'

export function Logo({ light = false, label = 'PACKING WORKSPACE' }: { light?: boolean; label?: string }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''}`}>
      <div className="brand-mark">
        <Box size={24} strokeWidth={2.2} />
      </div>
      <span>
        bluecore<span className="brand-dot">.</span>
        <small>{label}</small>
      </span>
    </div>
  )
}
