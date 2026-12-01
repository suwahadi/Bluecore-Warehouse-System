'use client'

import { useState } from 'react'
import { Cable, History, Tags } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeading } from '@/components/workspace/page-heading'
import type { SourceKind } from '@/domain/sources/versions'
import type { HistoryEntry, ProductCodeItem, SourceSummary, VersionView } from '@/server/services/data-source-service'
import { HistoryTab } from './history-tab'
import { ProductCodesTab } from './product-codes-tab'
import { SourceDialog } from './source-dialog'
import { SourcesTab } from './sources-tab'

export type DataTab = 'sources' | 'history' | 'codes'

type DataViewProps = {
  sources: SourceSummary[]
  history: HistoryEntry[]
  codes: { items: ProductCodeItem[]; manufacturers: Array<{ m: number; name: string }>; warnings: string[] }
  versions: Record<string, VersionView[]>
  initialTab: DataTab
}

export function DataView({ sources, history, codes, versions, initialTab }: DataViewProps) {
  const [tab, setTab] = useState<DataTab>(initialTab)
  const [managing, setManaging] = useState<SourceKind | null>(null)
  const managed = sources.find(source => source.source === managing) ?? null

  return (
    <>
      <PageHeading
        title="Hubungkan Data"
        description="Sumber data sistem dari file. Setiap perubahan meminta password dan tercatat."
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Hubungkan Data' }]}
      />
      <Tabs value={tab} onValueChange={value => setTab(value as DataTab)} className="op-management-tabs">
        <TabsList>
          <TabsTrigger value="sources">
            <Cable size={16} />
            Sumber data
          </TabsTrigger>
          <TabsTrigger value="history">
            <History size={16} />
            Riwayat perubahan
          </TabsTrigger>
          <TabsTrigger value="codes">
            <Tags size={16} />
            Kode produk
          </TabsTrigger>
        </TabsList>
        <TabsContent value="sources">
          <SourcesTab sources={sources} onManage={setManaging} />
        </TabsContent>
        <TabsContent value="history">
          <HistoryTab history={history} sources={sources} />
        </TabsContent>
        <TabsContent value="codes">
          <ProductCodesTab codes={codes} />
        </TabsContent>
      </Tabs>
      {managed && <SourceDialog source={managed} versions={versions[managed.source] ?? []} history={history.filter(entry => entry.source === managed.source)} onClose={() => setManaging(null)} />}
    </>
  )
}
