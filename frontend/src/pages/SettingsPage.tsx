import { Check, Lock, Moon, Palette, ShieldCheck, Sun, User } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert, SuccessAlert } from '../components/ErrorAlert'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDate, ROLE_LABELS } from '../lib/format'
import { useTheme } from '../lib/theme'
import type { User as UserType } from '../lib/types'

export function SettingsPage() {
  const { user, refresh } = useAuth()
  const { theme, setTheme } = useTheme()

  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (user) setFullName(user.full_name)
  }, [user])

  const handleProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setProfileError(null)
    setProfileSuccess(null)
    const value = fullName.trim()
    if (value.length < 3) {
      setProfileError('Le nom doit contenir au moins 3 caractères.')
      return
    }
    setSavingProfile(true)
    try {
      const updated = await api.patch<UserType>('/auth/profile/', { full_name: value })
      setFullName(updated.full_name)
      await refresh()
      setProfileSuccess('Profil mis à jour.')
    } catch (err) {
      setProfileError(errorMessage(err))
    } finally {
      setSavingProfile(false)
    }
  }

  const handlePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordError(null)
    setPasswordSuccess(null)
    if (newPassword.length < 10) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 10 caractères.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('La confirmation ne correspond pas au nouveau mot de passe.')
      return
    }
    setSavingPassword(true)
    try {
      const response = await api.post<{ detail: string }>('/auth/change-password/', {
        current_password: currentPassword,
        new_password: newPassword,
      })
      setPasswordSuccess(response.detail)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setPasswordError(errorMessage(err))
    } finally {
      setSavingPassword(false)
    }
  }

  if (!user) return null

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Compte"
        title="Settings"
        description="Gérez votre profil, votre mot de passe et l’apparence de l’interface."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold text-[var(--text)]">Profil</h2>
          </div>
          <form onSubmit={(event) => void handleProfile(event)} className="mt-4 space-y-4">
            <ErrorAlert message={profileError} onClose={() => setProfileError(null)} />
            <SuccessAlert message={profileSuccess} />
            <div>
              <label htmlFor="profile-name" className="label">
                Full name
              </label>
              <input
                id="profile-name"
                className="input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                maxLength={160}
                required
              />
            </div>
            <div>
              <p className="label">Adresse e-mail</p>
              <p className="rounded-lg border bg-[var(--surface-2)]/60 px-3.5 py-2.5 text-sm text-[var(--muted)]">
                {user.email}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                L’adresse e-mail ne peut pas être modifiée depuis cette interface.
              </p>
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
              {savingProfile ? <Spinner size={16} /> : <Check className="h-4 w-4" />}
              Save profile
            </button>
          </form>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold text-[var(--text)]">Password</h2>
          </div>
          <form onSubmit={(event) => void handlePassword(event)} className="mt-4 space-y-4">
            <ErrorAlert message={passwordError} onClose={() => setPasswordError(null)} />
            <SuccessAlert message={passwordSuccess} />
            <div>
              <label htmlFor="current-password" className="label">
                Password actuel
              </label>
              <input
                id="current-password"
                type="password"
                className="input"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <div>
              <label htmlFor="new-password" className="label">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                className="input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />
            </div>
            <div>
              <label htmlFor="confirm-password" className="label">
                Confirm le nouveau mot de passe
              </label>
              <input
                id="confirm-password"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword ? <Spinner size={16} /> : <Lock className="h-4 w-4" />}
              Mettre à jour le mot de passe
            </button>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Votre session reste active après le changement. Les autres sessions ne sont pas
              révoquées par ce prototype.
            </p>
          </form>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold text-[var(--text)]">Informations du compte</h2>
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Rôle</span>
              <span className="font-medium text-[var(--text)]">
                {user?.role_label ?? (user ? ROLE_LABELS[user.role] : '')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Organization</span>
              <span className="font-medium text-[var(--text)]">
                {user.organization?.name ?? 'None'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Status</span>
              <span className={user.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}>
                {user.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Joined on</span>
              <span className="font-medium text-[var(--text)]">{formatDate(user.date_joined)}</span>
            </div>
          </div>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold text-[var(--text)]">Apparence</h2>
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Choisissez le thème de l’interface. Le choix est enregistré dans ce navigateur.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                theme === 'light'
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <Sun className="h-4 w-4" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                theme === 'dark'
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <Moon className="h-4 w-4" />
              Dark
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}