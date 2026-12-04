export type KeyContext = {
  key: string
  ctrl: boolean
  buffer: string
  inField: boolean
  dialogOpen: boolean
  cartonOpen: boolean
  saving: boolean
}

export type KeyAction = { kind: 'ignore' } | { kind: 'append' } | { kind: 'scan' } | { kind: 'cancel' }

export const routeKey = (context: KeyContext): KeyAction => {
  if (context.dialogOpen || context.inField || context.ctrl) return { kind: 'ignore' }
  if (context.key === 'Escape') return context.cartonOpen && !context.saving ? { kind: 'cancel' } : { kind: 'ignore' }
  if (context.key === 'Enter') return context.buffer.trim() ? { kind: 'scan' } : { kind: 'ignore' }
  if (context.key.length !== 1) return { kind: 'ignore' }
  if (context.buffer === '' && context.key === ' ') return { kind: 'ignore' }
  return { kind: 'append' }
}

export const typedByHand = (length: number, elapsedMs: number): boolean => length > 3 && elapsedMs / length > 45
