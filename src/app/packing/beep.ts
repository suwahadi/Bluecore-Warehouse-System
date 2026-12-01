let context: AudioContext | null = null

export const beep = (count: 1 | 2 | 3, tone: 'ok' | 'error'): void => {
  if (typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  const start = context.currentTime
  for (let index = 0; index < count; index++) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = tone === 'error' ? 220 : 880
    gain.gain.value = 0.15
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start + index * 0.18)
    oscillator.stop(start + index * 0.18 + 0.12)
  }
}
