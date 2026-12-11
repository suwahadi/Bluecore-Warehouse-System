import { NextResponse, type NextRequest } from 'next/server'
import { recordingMediaOrigin } from './server/storage/media-origin'

const SESSION_COOKIE = 'bc_session'
const PUBLIC_PAGES = new Set(['/login'])

type PolicyEnv = Record<string, string | undefined>

const mediaSources = (env: PolicyEnv): string => {
  const endpoint = env.S3_ENDPOINT ?? ''
  if (env.STORAGE_DRIVER !== 's3' || env.S3_PLAYBACK !== 'direct' || !env.S3_BUCKET || !URL.canParse(endpoint)) return "media-src 'self'"
  return `media-src 'self' ${recordingMediaOrigin({ endpoint, bucket: env.S3_BUCKET, forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true' })}`
}

export const contentSecurityPolicy = (nonce: string, env: PolicyEnv = process.env): string => {
  const development = env.NODE_ENV === 'development'
  const httpsOrigin = (env.APP_ORIGIN ?? '').startsWith('https://')
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    mediaSources(env),
    "connect-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(httpsOrigin ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}

export function proxy(request: NextRequest) {
  if (!PUBLIC_PAGES.has(request.nextUrl.pathname) && !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const policy = contentSecurityPolicy(nonce)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|fonts|brand/|produk/|ocr/|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
