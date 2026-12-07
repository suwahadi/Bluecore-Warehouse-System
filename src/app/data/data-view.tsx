'use client'

import { useState } from 'react'
import { Cable, History, Tags } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeading } from '@/components/workspace/page-heading'
import type { HistoryEntry, ProductCodeItem, SourceSummary, VersionView } from '@/server/services/data-source-service'
import { DocumentDialog } from './document-dialog'
import { HistoryTab } from './history-tab'
import { ProductCodesTab } from './product-codes-tab'
import { SourceDialog } from './source-dialog'
import { sourceRowKey, sourceRows } from './source-rows'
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
  const [managing, setManaging] = useState<string | null>(null)
  const rows = sourceRows(sources)
  const managed = rows.find(row => sourceRowKey(row) === managing) ?? null

  return (
    <>
      <PageHeading
        title="Impor Data"
        description="Data sistem masuk lewat Impor file (.xlsx, .xlsm, .csv). SOP cukup dilihat lewat Lihat dokumen. Setiap perubahan meminta password dan tercatat."
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Impor Data' }]}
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
          <SourcesTab rows={rows} onManage={row => setManaging(sourceRowKey(row))} />
        </TabsContent>
        <TabsContent value="history">
          <HistoryTab history={history} sources={sources} />
        </TabsContent>
        <TabsContent value="codes">
          <ProductCodesTab codes={codes} />
        </TabsContent>
      </Tabs>
      {managed?.kind === 'table' && (
        <SourceDialog source={managed.summary} versions={versions[managed.summary.source] ?? []} history={history.filter(entry => entry.source === managed.summary.source)} onClose={() => setManaging(null)} />
      )}
      {managed?.kind === 'document' && <DocumentDialog document={managed.document} onClose={() => setManaging(null)} />}
    </>
  )
}
