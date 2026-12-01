import { Fragment, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

type Crumb = { label: string; href?: string }

type PageHeadingProps = { title: string; description: string; crumbs: Crumb[]; actions?: ReactNode }

export function PageHeading({ title, description, crumbs, actions }: PageHeadingProps) {
  return (
    <>
      <nav className="pg-crumbs page-crumbs" aria-label="Lokasi halaman">
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.label}>
            {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
            {crumb.href ? (
              <Link href={crumb.href}>{crumb.label}</Link>
            ) : (
              <span aria-current="page">{crumb.label}</span>
            )}
          </Fragment>
        ))}
      </nav>
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="heading-actions">{actions}</div>
      </div>
    </>
  )
}
