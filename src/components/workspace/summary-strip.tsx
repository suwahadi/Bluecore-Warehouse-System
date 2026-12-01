import type { LucideIcon } from 'lucide-react'

export type SummaryItem = { icon: LucideIcon; tone: '' | 'mint' | 'blue' | 'amber'; label: string; value: number; note: string }

export function SummaryStrip({ items }: { items: SummaryItem[] }) {
  return (
    <div className="op-management-summary">
      {items.map(({ icon: Icon, tone, label, value, note }) => (
        <div key={label}>
          <span className={`op-summary-icon ${tone}`.trim()}>
            <Icon size={22} />
          </span>
          <span>
            {label}
            <strong>
              {value}
              <small>{note}</small>
            </strong>
          </span>
        </div>
      ))}
    </div>
  )
}
