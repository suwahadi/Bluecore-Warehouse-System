import { createHash, randomBytes } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import { v7 } from 'uuid'

const ARGON2ID = 2

const PASSWORD_HASH_OPTIONS = { algorithm: ARGON2ID, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const

export const newId = (): string => v7()

export const newSessionToken = (): string => randomBytes(32).toString('base64url')

export const newTemporaryPassword = (): string => randomBytes(12).toString('base64url')

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

export const hashPassword = (password: string): Promise<string> => hash(password, PASSWORD_HASH_OPTIONS)

export const verifyPassword = (passwordHash: string, password: string): Promise<boolean> => verify(passwordHash, password)

let decoyHash: Promise<string> | undefined

export const burnPasswordCheck = async (password: string): Promise<false> => {
  decoyHash ??= hashPassword(randomBytes(16).toString('hex'))
  await verify(await decoyHash, password)
  return false
}
