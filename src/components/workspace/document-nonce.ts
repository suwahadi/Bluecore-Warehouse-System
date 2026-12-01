type NonceRoot = { querySelector: (selector: string) => { nonce?: string } | null }

export const documentNonce = (root: NonceRoot): string => root.querySelector('script[nonce]')?.nonce ?? ''
