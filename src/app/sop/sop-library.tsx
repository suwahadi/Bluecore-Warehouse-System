'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { SopArticle } from '@/components/sop/sop-article'
import { SopPicker } from '@/components/sop/sop-picker'
import { PageHeading } from '@/components/workspace/page-heading'
import { sopOf, type SopBundle, type SopId } from '@/domain/sop/catalog'

type SopLibraryProps = { bundle: SopBundle; initialId: SopId; manage: boolean }

export function SopLibrary({ bundle, initialId, manage }: SopLibraryProps) {
  const requested = useSearchParams()?.get('sop')
  const selected = bundle.sopIds.find(id => id === requested) ?? initialId
  const choose = (id: SopId) => window.history.replaceState(null, '', `?sop=${id}`)
  return (
    <>
      <PageHeading
        title="SOP"
        description="Panduan kerja Outbound. Laman yang berkaitan punya tombol SOP laman ini."
        crumbs={[{ label: 'Home', href: '/' }, { label: 'SOP' }]}
        actions={
          manage ? (
            <Link className="sop-manage" href="/data">
              Kelola file SOP
            </Link>
          ) : undefined
        }
      />
      <div className="sop-layout">
        <SopPicker sops={bundle.sopIds.map(id => sopOf(id))} value={selected} onChange={choose} />
        <div className="sop-panel">
          <SopArticle sop={sopOf(selected)} cartons={bundle.cartons} showDiffers={bundle.showDiffers} heading="h2" />
        </div>
      </div>
    </>
  )
}
