import { apiSend } from '@/lib/api-client'

export const sendAnnouncement = async (body: { text: string; until: string; producerIds?: string[] }) => apiSend('/api/v1/announcements', 'POST', body)

export const removeAnnouncement = async (id: string) => apiSend(`/api/v1/announcements/${id}`, 'DELETE')
