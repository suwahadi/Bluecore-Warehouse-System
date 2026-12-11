import { CircleAlert } from 'lucide-react'

export function ErrorNotice({ text }: { text: string }) {
  return (
    <div className="scan-notice obk-tone-error" role="alert">
      <CircleAlert size={28} />
      <strong>{text}</strong>
    </div>
  )
}
