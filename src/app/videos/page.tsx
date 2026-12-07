import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { recordingListQuery } from '@/server/api-schemas'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { latestRecordingOfCarton, listRecordings, type RecordingFilter } from '@/server/services/recording-archive-service'
import { VideosView } from './videos-view'
import '@/components/workspace/data-sheet.css'
import './videos.css'

type Params = Record<string, string | string[] | undefined>

const canOpen = (session: AuthContext): boolean => session.permissions.includes('video.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Arsip Video · Bluecore', canOpen)

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value) || undefined

const filterFrom = (params: Params): RecordingFilter => {
  const field = <K extends keyof RecordingFilter>(key: K): RecordingFilter[K] | undefined => {
    const parsed = recordingListQuery.shape[key].safeParse(first(params[key]))
    return parsed.success ? (parsed.data as RecordingFilter[K]) : undefined
  }
  return { cari: field('cari'), jenis: field('jenis'), stasiun: field('stasiun'), packer: field('packer'), tanggal: field('tanggal'), produsen: field('produsen'), halaman: field('halaman') }
}

export default async function VideosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const params = await searchParams
  const filter = filterFrom(params)
  const resi = first(params.resi)
  const [page, openId] = await Promise.all([listRecordings(session, filter), resi ? latestRecordingOfCarton(session, resi) : Promise.resolve(null)])
  return (
    <WorkspaceShell session={session} activeHref="/videos" title="Arsip Video">
      <VideosView page={page} filter={filter} superadmin={session.role === 'superadmin'} openId={openId} />
    </WorkspaceShell>
  )
}
