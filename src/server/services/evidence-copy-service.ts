import { createHash } from 'node:crypto'
import { asc, gt } from 'drizzle-orm'
import { db } from '../db/client'
import { shipmentFiles } from '../db/schema'
import type { EvidenceStore } from '../storage/evidence'

const COPY_BATCH = 100

type EvidenceRow = { id: string; storedPath: string; size: number; sha256: string }

type CopyOutcome = 'copied' | 'skipped' | 'mismatched' | 'missing'

const copyOne = async (from: EvidenceStore, to: EvidenceStore, row: EvidenceRow): Promise<CopyOutcome> => {
  if ((await to.size(row.storedPath)) === row.size) return 'skipped'
  const bytes = await from.read(row.storedPath)
  if (!bytes) return 'missing'
  if (bytes.byteLength !== row.size || createHash('sha256').update(bytes).digest('hex') !== row.sha256) return 'mismatched'
  await to.write(row.storedPath, bytes)
  if ((await to.size(row.storedPath)) === row.size) return 'copied'
  await to.remove(row.storedPath)
  return 'mismatched'
}

export const copyEvidenceFiles = async (from: EvidenceStore, to: EvidenceStore): Promise<{ copied: number; skipped: number; mismatched: string[]; missing: string[] }> => {
  const result = { copied: 0, skipped: 0, mismatched: [] as string[], missing: [] as string[] }
  let after = ''
  for (;;) {
    const rows = await db()
      .select({ id: shipmentFiles.id, storedPath: shipmentFiles.storedPath, size: shipmentFiles.size, sha256: shipmentFiles.sha256 })
      .from(shipmentFiles)
      .where(gt(shipmentFiles.id, after))
      .orderBy(asc(shipmentFiles.id))
      .limit(COPY_BATCH)
    if (rows.length === 0) return result
    for (const row of rows) {
      const outcome = await copyOne(from, to, row)
      if (outcome === 'copied' || outcome === 'skipped') result[outcome] += 1
      else result[outcome].push(row.id)
    }
    after = rows[rows.length - 1]!.id
  }
}
