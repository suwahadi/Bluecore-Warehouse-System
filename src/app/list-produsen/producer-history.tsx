import { historyTime } from '@/domain/producer/directory'
import type { ProducerHistoryRow } from '@/server/services/producer-list-service'

export function ProducerHistory({ rows }: { rows: ProducerHistoryRow[] }) {
  if (rows.length === 0) return null
  return (
    <section className="sop-panel ob-panel producer-history">
      <header>
        <h2>Riwayat</h2>
      </header>
      <div className="ds-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Waktu</th>
              <th scope="col">Oleh</th>
              <th scope="col">Perubahan</th>
              <th scope="col">Catatan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <th scope="row">{historyTime(row.at)}</th>
                <td>{row.by ?? '—'}</td>
                <td>{row.change}</td>
                <td>{row.note ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
