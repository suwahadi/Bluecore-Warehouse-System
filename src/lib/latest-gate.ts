export type LatestGate = { begin: () => () => boolean; cancel: () => void }

export const createLatestGate = (): LatestGate => {
  let latest = 0
  return {
    begin: () => {
      latest += 1
      const ticket = latest
      return () => ticket === latest
    },
    cancel: () => {
      latest += 1
    },
  }
}
