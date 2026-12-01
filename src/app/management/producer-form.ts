import type { ProducerView } from '@/server/services/producer-service'

export type ProducerForm = { code: string; name: string; manufacturerNo: string; labelName: string; status: 'active' | 'inactive' }

export const numberOrNull = (text: string): number | null => (text.trim() === '' ? null : Number(text))

export const producerChanges = (producer: ProducerView, form: ProducerForm): Record<string, unknown> => {
  const next = {
    code: form.code.trim().toUpperCase(),
    name: form.name.trim(),
    manufacturerNo: numberOrNull(form.manufacturerNo),
    labelName: form.labelName.trim() || null,
    status: form.status,
  }
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== producer[key as keyof typeof next]))
}
