'use client'

import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Box, Check, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { apiSend, errorMessageOf } from '@/lib/api-client'

type PasswordFieldProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  placeholder: string
  invalid: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}

function PasswordField({ id, label, value, onChange, autoComplete, placeholder, invalid, inputRef }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <span className="access-password">
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={placeholder}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'access-error' : undefined}
        />
        <button type="button" onClick={() => setVisible(current => !current)} aria-pressed={visible} aria-controls={id}>
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          <span>{visible ? 'Sembunyikan' : 'Lihat'}</span>
        </button>
      </span>
    </>
  )
}

function SignInForm({ onPasswordChangeRequired }: { onPasswordChangeRequired: (temporaryPassword: string) => void }) {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const usernameInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    usernameInput.current?.focus()
  }, [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    const result = await apiSend('/api/v1/auth/login', 'POST', { username, password })
    if (result.ok) {
      if (result.data?.mustChangePassword) {
        onPasswordChangeRequired(password)
        return
      }
      router.replace('/')
      router.refresh()
      return
    }
    setSubmitting(false)
    setError(errorMessageOf(result))
    setPassword('')
    const retryInput = username.trim() ? passwordInput : usernameInput
    retryInput.current?.focus()
  }

  const clearError = () => setError('')

  return (
    <>
      <span className="op-overline">SELAMAT DATANG KEMBALI</span>
      <h2>Masuk ke akun Anda.</h2>
      <p className="op-login-description">Gunakan username dan password dari pengelola akun.</p>
      <form className="op-form access-password-form" onSubmit={submit}>
        <label htmlFor="access-username">Username</label>
        <input
          ref={usernameInput}
          id="access-username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={event => {
            setUsername(event.target.value)
            clearError()
          }}
          placeholder="Masukkan username"
          aria-invalid={!!error}
          aria-describedby={error ? 'access-error' : undefined}
        />
        <PasswordField
          id="access-password"
          label="Password"
          value={password}
          onChange={value => {
            setPassword(value)
            clearError()
          }}
          autoComplete="current-password"
          placeholder="Masukkan password"
          invalid={!!error}
          inputRef={passwordInput}
        />
        {error && (
          <p id="access-error" className="op-error-text" role="alert">
            {error}
          </p>
        )}
        <Button className="op-login-submit" type="submit" disabled={submitting || !username.trim() || !password}>
          {submitting ? 'Memeriksa…' : 'Masuk'}
          <ArrowRight size={19} />
        </Button>
      </form>
      <p className="access-badge-help">Lupa password? Hubungi pengelola akun.</p>
    </>
  )
}

function NewPasswordForm({ temporaryPassword, onSessionLost }: { temporaryPassword: string | null; onSessionLost: (message: string) => void }) {
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState(temporaryPassword ?? '')
  const [newPassword, setNewPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const firstInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    firstInput.current?.focus()
  }, [])

  const edit = (setter: (value: string) => void) => (value: string) => {
    setter(value)
    setError('')
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (newPassword !== repeatPassword) {
      setError('Password baru dan ulangannya tidak sama.')
      return
    }
    setBusy(true)
    const result = await apiSend('/api/v1/auth/password', 'PUT', { currentPassword, newPassword })
    if (result.ok) {
      router.replace('/')
      router.refresh()
      return
    }
    if (result.status === 401) {
      onSessionLost(errorMessageOf(result))
      return
    }
    setBusy(false)
    setError(errorMessageOf(result))
  }

  const signOut = async () => {
    setBusy(true)
    await apiSend('/api/v1/auth/logout', 'POST')
    onSessionLost('')
  }

  return (
    <>
      <span className="op-overline">SATU LANGKAH LAGI</span>
      <h2>Buat password baru.</h2>
      <p className="op-login-description">Password dari pengelola akun hanya untuk masuk pertama. Ganti dengan password milik Anda sendiri.</p>
      <form className="op-form access-password-form" onSubmit={submit}>
        {temporaryPassword === null && (
          <PasswordField
            id="access-current-password"
            label="Password sementara"
            value={currentPassword}
            onChange={edit(setCurrentPassword)}
            autoComplete="current-password"
            placeholder="Password dari pengelola akun"
            invalid={!!error}
            inputRef={firstInput}
          />
        )}
        <PasswordField
          id="access-new-password"
          label="Password baru"
          value={newPassword}
          onChange={edit(setNewPassword)}
          autoComplete="new-password"
          placeholder="Minimal 8 karakter"
          invalid={!!error}
          inputRef={temporaryPassword === null ? undefined : firstInput}
        />
        <PasswordField
          id="access-repeat-password"
          label="Ulangi password baru"
          value={repeatPassword}
          onChange={edit(setRepeatPassword)}
          autoComplete="new-password"
          placeholder="Ketik ulang password baru"
          invalid={!!error}
        />
        {error && (
          <p id="access-error" className="op-error-text" role="alert">
            {error}
          </p>
        )}
        <Button className="op-login-submit" type="submit" disabled={busy || !currentPassword || !newPassword || !repeatPassword}>
          {busy ? 'Menyimpan…' : 'Simpan dan masuk'}
          <ArrowRight size={19} />
        </Button>
      </form>
      <p className="access-badge-help">
        Minimal 8 karakter dan tidak sama dengan username.{' '}
        <button className="access-cancel" type="button" onClick={signOut} disabled={busy}>
          Keluar
        </button>
      </p>
    </>
  )
}

type Step = { kind: 'sign-in'; notice: string } | { kind: 'new-password'; temporaryPassword: string | null }

export function LoginScreen({ passwordChangePending }: { passwordChangePending: boolean }) {
  const router = useRouter()
  const [step, setStep] = useState<Step>(passwordChangePending ? { kind: 'new-password', temporaryPassword: null } : { kind: 'sign-in', notice: '' })

  const backToSignIn = (notice: string) => {
    setStep({ kind: 'sign-in', notice })
    router.refresh()
  }

  return (
    <main className="op-login access-login">
      <section className="op-login-story">
        <Link href="/login" aria-label="Halaman masuk Bluecore">
          <Logo light />
        </Link>
        <div className="op-login-story-main">
          <div className="op-login-eyebrow">
            <span />
            PACK WITH CONFIDENCE
          </div>
          <h1>
            Setiap paket.
            <br />
            Satu bukti.
            <br />
            <em>Sepenuh hati.</em>
          </h1>
          <p>
            Dari scan pertama hingga paket siap kirim.
            <br />
            Seluruh cerita packing, tersimpan rapi.
          </p>
          <div className="op-login-illustration" aria-hidden="true">
            <div className="op-illustration-orbit orbit-one" />
            <div className="op-illustration-orbit orbit-two" />
            <div className="op-login-camera">
              <div className="op-login-camera-top">
                <span>
                  <i />
                  REC
                </span>
                <span>BLUECORE</span>
              </div>
              <div className="op-login-box">
                <Box size={81} strokeWidth={0.9} />
                <span>BLUECORE</span>
              </div>
              <div className="op-login-camera-footer">
                <Check size={15} />
                Scan · Periksa · Simpan
                <ShieldCheck size={18} />
              </div>
            </div>
            <div className="op-login-floating">
              <ShieldCheck size={24} />
              <span>
                Setiap langkah<strong>Tercatat dengan rapi.</strong>
              </span>
            </div>
          </div>
        </div>
        <div className="op-login-story-footer">
          <span>OUTBOUND PACKING SYSTEM · BLUECORE</span>
          <span>Jakarta, Indonesia</span>
        </div>
      </section>
      <section className="op-login-form-side">
        <div className="op-login-form-wrap">
          {step.kind === 'sign-in' ? (
            <>
              {step.notice && (
                <p className="op-error-text access-notice" role="alert">
                  {step.notice}
                </p>
              )}
              <SignInForm onPasswordChangeRequired={temporaryPassword => setStep({ kind: 'new-password', temporaryPassword })} />
            </>
          ) : (
            <NewPasswordForm temporaryPassword={step.temporaryPassword} onSessionLost={backToSignIn} />
          )}
          <div className="op-login-security">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>Gunakan akun milik Anda sendiri.</span>
          </div>
        </div>
        <footer className="op-login-footer">
          © 2026 PT Media Periklanan Indonesia
          <span>Dipakai oleh Bluecore.</span>
        </footer>
      </section>
    </main>
  )
}
