import { ExternalLink } from 'lucide-react'
import type { Sop } from '@/domain/sop/catalog'
import { documentLinkShown, documentOf } from '@/domain/sop/documents'
import { sopTableDiffers, type SopCartonRow } from '@/domain/sop/sop-table'
import { formatDay } from '@/lib/format'

type SopArticleProps = { sop: Sop; cartons: SopCartonRow[]; showDiffers: boolean; heading: 'h2' | 'h3' }

const layerText = (row: SopCartonRow): string => [row.layer && `Layer: ${row.layer}`, row.partition && `Sekat: ${row.partition}`].filter(Boolean).join('. ') || '—'

function CartonTable({ cartons, showDiffers }: { cartons: SopCartonRow[]; showDiffers: boolean }) {
  return (
    <div className="sop-scroll" tabIndex={0} role="region" aria-label="Tabel susunan kardus">
      {cartons.length === 0 ? (
        <p>Standar Kardus 03B belum diimpor.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Kemasan</th>
              <th scope="col">Kardus</th>
              <th scope="col">Isi</th>
              <th scope="col">Susunan</th>
              <th scope="col">Layer dan sekat</th>
            </tr>
          </thead>
          <tbody>
            {cartons.map(row => {
              const differs = showDiffers ? sopTableDiffers(row) : ''
              return (
                <tr key={`${row.package} ${row.size} ${row.box}`}>
                  <th scope="row">{`${row.package} ${row.size}`}</th>
                  <td>{row.box}</td>
                  <td>
                    <strong>{row.perBox}</strong>
                    {differs && <small className="sop-differs">{differs}</small>}
                  </td>
                  <td>{row.layout || '—'}</td>
                  <td>{layerText(row)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function SopArticle({ sop, cartons, showDiffers, heading: Heading }: SopArticleProps) {
  const document = documentOf(sop.id)
  const link = document && documentLinkShown(document.link) ? document.link : ''
  return (
    <article className="sop-article">
      <header>
        <div>
          <Heading>{sop.title}</Heading>
          <p>{sop.summary}</p>
        </div>
        <div className="sop-actions">
          {link && (
            <a href={link} target="_blank" rel="noreferrer">
              <ExternalLink size={17} aria-hidden="true" />
              Lihat dokumen
            </a>
          )}
        </div>
      </header>
      {sop.id === 'sop-karton' && <CartonTable cartons={cartons} showDiffers={showDiffers} />}
      {sop.sections.map(section => (
        <section key={section.title}>
          <h4>{section.title}</h4>
          <ul>
            {section.items.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      {sop.ready && <footer>{`Ringkasan dari dokumen revisi ${formatDay(document?.sourceDate ?? '')}.`}</footer>}
    </article>
  )
}
