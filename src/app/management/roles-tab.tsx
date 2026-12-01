import { Check, ShieldCheck } from 'lucide-react'
import { ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from '@/domain/roles'

export function RolesTab() {
  return (
    <section className="op-panel op-roles-panel">
      <div>
        <span className="op-summary-icon mint">
          <ShieldCheck size={26} />
        </span>
        <h2>Peran dan akses</h2>
        <p>Tiga peran. Hak akses dan cakupan produsen diperiksa di server untuk setiap permintaan.</p>
      </div>
      <div className="op-role-grid">
        {ROLES.map(role => (
          <article key={role}>
            <strong>{ROLE_LABEL[role]}</strong>
            <p>{ROLE_DESCRIPTION[role]}</p>
            <span>
              <Check size={14} />
              Login username dan password
            </span>
          </article>
        ))}
      </div>
    </section>
  )
}
