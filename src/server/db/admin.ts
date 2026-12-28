import path from 'node:path'
import { drizzle } from 'drizzle-orm/mysql2'
import { migrate } from 'drizzle-orm/mysql2/migrator'
import mysql from 'mysql2/promise'
import { connectionOptions } from './client'
import { APP_TABLES, APPEND_ONLY_TABLES } from './schema'

export const DEFAULT_APP_HOSTS: readonly string[] = ['localhost', '127.0.0.1']

export const parseAppHosts = (value: string | undefined): string[] => {
  if (!value) return [...DEFAULT_APP_HOSTS]
  const hosts = value.split(',').map(host => host.trim()).filter(Boolean)
  if (hosts.length === 0) throw new Error('DATABASE_APP_HOSTS harus berisi minimal satu host.')
  if (!hosts.every(host => /^[A-Za-z0-9._%:-]+$/.test(host))) throw new Error('DATABASE_APP_HOSTS hanya boleh berisi host MySQL: huruf, angka, titik, minus, garis bawah, %, dan titik dua.')
  return hosts
}
const MYSQL_NONEXISTING_TABLE_GRANT = 1147

const ignoreMissingGrant = (error: unknown): void => {
  if ((error as { errno?: number }).errno !== MYSQL_NONEXISTING_TABLE_GRANT) throw error
}

type AppAccount = { database: string; user: string; password: string }

const appAccount = (appUrl: string): AppAccount => {
  const url = new URL(appUrl)
  const database = decodeURIComponent(url.pathname.slice(1))
  const user = decodeURIComponent(url.username)
  const password = decodeURIComponent(url.password)
  if (!/^[A-Za-z0-9_]+$/.test(database) || !/^[A-Za-z0-9_]+$/.test(user)) throw new Error('Nama database dan user aplikasi hanya boleh huruf, angka, dan garis bawah.')
  if (password.length < 16) throw new Error('Password user database aplikasi minimal 16 karakter.')
  return { database, user, password }
}

const serverUrl = (adminUrl: string): string => {
  const url = new URL(adminUrl)
  url.pathname = '/'
  return url.toString()
}

const withConnection = async <T>(uri: string, work: (connection: mysql.Connection) => Promise<T>): Promise<T> => {
  const connection = await mysql.createConnection({ uri, multipleStatements: false, ...connectionOptions })
  try {
    return await work(connection)
  } finally {
    await connection.end()
  }
}

export const setupDatabase = async (adminUrl: string, appUrl: string, hosts: readonly string[] = DEFAULT_APP_HOSTS): Promise<void> => {
  const account = appAccount(appUrl)
  await withConnection(serverUrl(adminUrl), async connection => {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${account.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`)
    for (const host of hosts) {
      await connection.query('CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?', [account.user, host, account.password])
      await connection.query('ALTER USER ?@? IDENTIFIED BY ?', [account.user, host, account.password])
    }
  })
}

export const migrateDatabase = async (adminUrl: string, appUrl: string, hosts: readonly string[] = DEFAULT_APP_HOSTS): Promise<void> => {
  const account = appAccount(appUrl)
  const target = new URL(serverUrl(adminUrl))
  target.pathname = `/${account.database}`
  await withConnection(target.toString(), async connection => {
    await migrate(drizzle(connection), { migrationsFolder: path.join(process.cwd(), 'drizzle') })
    for (const host of hosts) {
      for (const table of APP_TABLES) {
        await connection.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${account.database}\`.\`${table}\` TO ?@?`, [account.user, host])
      }
      for (const table of APPEND_ONLY_TABLES) {
        await connection.query(`REVOKE ALL PRIVILEGES ON \`${account.database}\`.\`${table}\` FROM ?@?`, [account.user, host]).catch(ignoreMissingGrant)
        await connection.query(`GRANT SELECT, INSERT ON \`${account.database}\`.\`${table}\` TO ?@?`, [account.user, host])
      }
    }
  })
}

export const truncateAll = async (adminUrl: string, appUrl: string): Promise<void> => {
  const account = appAccount(appUrl)
  const target = new URL(serverUrl(adminUrl))
  target.pathname = `/${account.database}`
  await withConnection(target.toString(), async connection => {
    const tables = [...APP_TABLES, ...APPEND_ONLY_TABLES]
    const [filled] = await connection.query<mysql.RowDataPacket[]>(tables.map(table => `SELECT '${table}' AS name FROM DUAL WHERE EXISTS (SELECT 1 FROM \`${table}\`)`).join(' UNION ALL '))
    await connection.query('SET FOREIGN_KEY_CHECKS = 0')
    for (const { name } of filled) await connection.query(`TRUNCATE TABLE \`${name}\``)
    await connection.query('SET FOREIGN_KEY_CHECKS = 1')
  })
}
