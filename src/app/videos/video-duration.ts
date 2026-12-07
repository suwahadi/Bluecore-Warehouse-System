type DurationTarget = {
  duration: number
  currentTime: number
  addEventListener(type: 'durationchange', listener: () => void): void
  removeEventListener(type: 'durationchange', listener: () => void): void
}

export const settleDuration = (video: DurationTarget): void => {
  if (Number.isFinite(video.duration)) return
  const settle = (): void => {
    if (!Number.isFinite(video.duration)) return
    video.removeEventListener('durationchange', settle)
    video.currentTime = 0
  }
  video.addEventListener('durationchange', settle)
  video.currentTime = Number.MAX_SAFE_INTEGER
}
