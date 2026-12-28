import Link from 'next/link'

export function StoredLink({ texts, query }: { texts: string[]; query: string }) {
  const needle = query.toLowerCase()
  const found = texts.filter(text => text.toLowerCase().includes(needle)).length
  if (found === 0) return null
  return (
    <p className="po-stored-link">
      <Link href={`/po/tersimpan?cari=${encodeURIComponent(query)}`}>{`${found.toLocaleString('id-ID')} PO ditemukan di PO Tersimpan`}</Link>
    </p>
  )
}
