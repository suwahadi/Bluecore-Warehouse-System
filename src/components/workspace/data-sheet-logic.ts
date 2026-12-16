export type SheetSort = { key: string; direction: 'asc' | 'desc' } | null

export const nextSort = (current: SheetSort, key: string): SheetSort =>
  current?.key === key && current.direction === 'asc' ? { key, direction: 'desc' } : { key, direction: 'asc' }

const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' })

export const sortRows = <T>(rows: T[], value: (row: T) => string | number, direction: 'asc' | 'desc'): T[] => {
  const sign = direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    const order = typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right))
    return order * sign
  })
}

export const clampWidth = (width: number): number => Math.min(640, Math.max(56, Math.round(width)))

export const headingMinWidth = (label: string, measure: (word: string) => number, chrome: number): number =>
  Math.ceil(Math.max(0, ...label.split(/\s+/).filter(Boolean).map(measure)) + chrome)

export const fitWidths = (widths: readonly number[], minimums: readonly number[]): number[] => widths.map((width, index) => Math.max(width, minimums[index] ?? 0))

export const visibleColumns = (keys: string[], hidden: readonly string[], forced: string | null): string[] => {
  const shown = keys.filter(key => !hidden.includes(key) || key === forced)
  return shown.length > 0 ? shown : keys
}

export const readStored = (key: string): unknown => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

export const writeStored = (key: string, value: unknown): void => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

export const pinRows = <T>(rows: T[], pin: ((row: T) => boolean) | undefined): T[] => (pin ? [...rows.filter(row => pin(row)), ...rows.filter(row => !pin(row))] : rows)

export const sameKeys = (a: string[], b: string[]): boolean => a.length === b.length && a.every(key => b.includes(key))
