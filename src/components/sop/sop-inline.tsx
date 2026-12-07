import { sopOf, type SopBundle } from '@/domain/sop/catalog'
import { SopArticle } from './sop-article'

export function SopInline({ bundle }: { bundle: SopBundle }) {
  if (bundle.sopIds.length === 0) return null
  return (
    <div className="sop-inline">
      {bundle.sopIds.map(id => {
        const sop = sopOf(id)
        return (
          <details key={sop.id}>
            <summary>{sop.title}</summary>
            <SopArticle sop={sop} cartons={bundle.cartons} showDiffers={bundle.showDiffers} heading="h3" />
          </details>
        )
      })}
    </div>
  )
}
