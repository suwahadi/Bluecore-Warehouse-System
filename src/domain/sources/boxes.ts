export const BOX_NAMES = ['L', 'XL', 'Logisto'] as const

export type BoxName = (typeof BOX_NAMES)[number]

export type CartonBox = `Kardus ${BoxName}`

export const CARTON_BOXES = ['Kardus L', 'Kardus XL', 'Kardus Logisto'] as const satisfies readonly CartonBox[]

export const boxNameOf = (box: string | null): BoxName | null => BOX_NAMES.find(name => box === `Kardus ${name}`) ?? null

export const boxNameIn = (text: string): BoxName | null => {
  const found = /^\s*(XL|L|Logisto)\b/i.exec(text)?.[1]?.toLowerCase()
  return BOX_NAMES.find(name => name.toLowerCase() === found) ?? null
}
