export const HIDDEN_KEY = 'bluecore-home-hidden-producers'

export const hiddenProducersOf = (stored: unknown): string[] => (Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : [])

export const visibilityLabel = (ids: readonly string[], hidden: readonly string[]): string => {
  const shown = ids.filter(id => !hidden.includes(id)).length
  return shown === ids.length ? 'Tampilan produsen' : `Tampilan produsen (${shown}/${ids.length})`
}
