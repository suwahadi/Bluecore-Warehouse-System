import type { ImportReview } from '@/server/services/data-source-service'

export const replaceableKeys = (review: ImportReview): string[] => (review.merge?.conflicts ?? []).filter(conflict => conflict.locked === null).map(conflict => conflict.key)
