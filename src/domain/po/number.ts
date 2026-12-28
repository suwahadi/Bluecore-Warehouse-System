export const poNumberKey = (number: string): string =>
  number
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^PO\.?0*(\d+)/, 'PO.$1')

export const numberKeyOf = (order: { producerId: string; number: string }): string => `${order.producerId}:${poNumberKey(order.number)}`

export const labelYearOf = (number: string, issued: string): number | null => {
  const named = [...number.matchAll(/\/\s*(20\d{2})(?!\d)/g)].at(-1)?.[1]
  const year = named ?? /^(\d{4})-/.exec(issued)?.[1]
  return year ? Number(year) : null
}

export type IssueNote = { issue: number; rejected: { reason: string; at: string } | null }

export const issueName = (issue: number): string => `Terbitan ke-${issue}`

export const issueText = (issue: number): string | null => (issue > 1 ? issueName(issue) : null)

export const rejectedIssueText = (issue: number): string => `${issueName(issue)} · sudah di-reject`

export const cartonIssueText = ({ issue, rejected }: IssueNote): string | null => {
  if (rejected) return rejectedIssueText(issue)
  return issue > 1 ? `Terbitan ke-${issue} · pernah reject ${issue - 1} kali` : null
}
