import { eq } from 'drizzle-orm'
import { db } from '@/server/db/client'
import { productionJobs } from '@/server/db/schema'

export const closeJobRaw = async (jobId: string): Promise<void> => {
  await db().update(productionJobs).set({ active: null }).where(eq(productionJobs.id, jobId))
}

export const jobIdOf = async (number: string): Promise<string> => {
  const [job] = await db().select({ id: productionJobs.id }).from(productionJobs).where(eq(productionJobs.number, number))
  if (!job) throw new Error(`Pekerjaan ${number} tidak ada.`)
  return job.id
}
