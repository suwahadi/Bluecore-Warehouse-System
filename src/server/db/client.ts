import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import mysql from 'mysql2/promise'
import { config } from '../config'
import * as schema from './schema'

export type Database = MySql2Database<typeof schema>
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type Executor = Database | Transaction

const holder = globalThis as unknown as { bluecoreDb?: { pool: mysql.Pool; db: Database } }

export const connectionOptions = { timezone: 'Z', dateStrings: true, supportBigNumbers: true } as const

export const db = (): Database => {
  if (!holder.bluecoreDb) {
    const pool = mysql.createPool({ uri: config().databaseUrl, connectionLimit: 10, ...connectionOptions })
    holder.bluecoreDb = { pool, db: drizzle(pool, { schema, mode: 'default' }) }
  }
  return holder.bluecoreDb.db
}

export const closeDb = async (): Promise<void> => {
  const current = holder.bluecoreDb
  holder.bluecoreDb = undefined
  await current?.pool.end()
}
