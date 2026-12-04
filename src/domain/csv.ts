const FORMULA_START = /^[=+\-@\t\r]/

export const csvCell = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : String(value)
  const guarded = FORMULA_START.test(text) ? `'${text}` : text
  return `"${guarded.replace(/"/g, '""')}"`
}

export const toCsv = (rows: readonly (readonly unknown[])[], separator = ','): string => '﻿' + rows.map(row => row.map(csvCell).join(separator)).join('\r\n') + '\r\n'
