import type { ReactNode } from 'react'
import { Search } from 'lucide-react'

type PanelProps = { title: string; description: string; tools?: ReactNode; children: ReactNode; footer?: ReactNode }

export function Panel({ title, description, tools, children, footer }: PanelProps) {
  return (
    <section className="op-panel">
      <div className="op-management-toolbar">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {tools}
      </div>
      {children}
      {footer}
    </section>
  )
}

type SearchFieldProps = { label: string; placeholder: string; value: string; onChange: (value: string) => void }

export function SearchField({ label, placeholder, value, onChange }: SearchFieldProps) {
  return (
    <div className="op-small-search">
      <Search size={16} />
      <input aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
    </div>
  )
}
