import { issueText } from '@/domain/po/number'

export function IssueTag({ issue }: { issue: number }) {
  const text = issueText(issue)
  return text && <small className="issue-tag">{text}</small>
}
