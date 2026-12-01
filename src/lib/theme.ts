export const THEMES = ['light', 'dark', 'contrast'] as const
export type Theme = (typeof THEMES)[number]

export const THEME_COOKIE = 'bluecore-theme'

export const parseTheme = (value: string | undefined): Theme => THEMES.find(theme => theme === value) ?? 'light'

export const nextTheme = (theme: Theme): Theme => THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'light'

export const themeCookie = (theme: Theme): string => `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`
