export type MediaOriginSettings = { endpoint: string; bucket: string; forcePathStyle: boolean }

export const recordingMediaOrigin = (settings: MediaOriginSettings): string => {
  const endpoint = new URL(settings.endpoint)
  return settings.forcePathStyle ? endpoint.origin : `${endpoint.protocol}//${settings.bucket}.${endpoint.host}`
}
