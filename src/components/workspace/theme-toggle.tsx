'use client'

import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { nextTheme, parseTheme, themeCookie, type Theme } from '@/lib/theme'

export function ThemeToggle({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setTheme] = useState(initialTheme)

  const toggle = () => {
    const next = nextTheme(parseTheme(document.documentElement.dataset.theme))
    document.documentElement.dataset.theme = next
    document.cookie = themeCookie(next)
    setTheme(next)
  }

  return (
    <button type="button" className="icon-button" aria-label="Ganti tema" onClick={toggle}>
      {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  )
}
