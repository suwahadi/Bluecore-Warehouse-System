export const requiredEnv = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`Variabel lingkungan ${name} belum diisi.`)
  return value
}

export const runScript = (work: () => Promise<string>): void => {
  work()
    .then(message => {
      process.stdout.write(`${message}\n`)
      process.exit(0)
    })
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      process.exit(1)
    })
}
