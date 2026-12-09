import {
  ArrowLeft,
  Blocks,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ErrorAlert } from '../components/ErrorAlert'
import { FullPageLoader, Spinner } from '../components/Spinner'
import { errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { roleHome } from '../lib/format'
import { useTheme } from '../lib/theme'

const demoAccounts = [
  {
    role: 'Administrateur',
    email: 'admin@certifychain.test',
    password: 'AdminDemo2026!',
    description: 'Gère les organisations, les utilisateurs et les autorisations on-chain.',
  },
  {
    role: 'Issuer',
    email: 'emetteur@certifychain.test',
    password: 'EmetteurDemo2026!',
    description: 'Certifie et révoque les documents de son organisation.',
  },
  {
    role: 'Étudiant',
    email: 'etudiant@certifychain.test',
    password: 'EtudiantDemo2026!',
    description: 'Consulte les documents certifiés à son nom.',
  },
]

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) return <FullPageLoader label="Loading..." />
  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from.startsWith('/') ? from : roleHome(user.role)} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const loggedUser = await login(email.trim(), password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from.startsWith('/') ? from : roleHome(loggedUser.role), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-screen bg-[var(--bg)] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-[var(--sidebar)] p-10 lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-40" />
        <div className="pointer-events-none absolute -left-24 top-1/3 h-80 w-80 rounded-full bg-primary/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />

        <Link to="/" className="relative flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-white shadow-lg shadow-primary/30">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <span>
            <span className="block font-heading text-lg font-bold text-white">CertifyChain</span>
            <span className="block text-xs text-[var(--sidebar-text)]">
              Certification académique vérifiable
            </span>
          </span>
        </Link>

        <div className="relative my-auto max-w-md">
          <p className="mb-3 inline-flex rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
            Educational prototype
          </p>
          <h1 className="font-heading text-4xl font-extrabold leading-tight text-white">
            Une empreinte.
            <br />
            Une preuve vérifiable.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--sidebar-text)]">
            CertifyChain associe chaque PDF à son empreinte SHA-256 et inscrit la preuve dans un
            registre blockchain local. Aucun fichier n'est stocké sur le serveur.
          </p>
          <ul className="mt-8 space-y-3">
            {[
              {
                icon: Fingerprint,
                text: 'Fingerprint SHA-256 calculée côté serveur, jamais le contenu du PDF.',
              },
              {
                icon: Blocks,
                text: 'Registre Hardhat local : émission, révocation et autorisations.',
              },
              {
                icon: ShieldCheck,
                text: 'Verification publique par téléversement, sans compte requis.',
              },
            ].map((item) => (
              <li key={item.text} className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-accent">
                  <item.icon className="h-4 w-4" />
                </span>
                <span className="text-sm leading-relaxed text-[var(--sidebar-text)]">{item.text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[11px] leading-relaxed text-white/30">
          Données fictives · Network local 31337 · Aucune valeur officielle
        </p>
      </div>

      <div className="relative flex flex-col px-5 py-8 sm:px-8">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back au site
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div className="mb-7 lg:hidden">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-white">
              <ShieldCheck className="h-6 w-6" />
            </span>
          </div>
          <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[var(--text)]">
            Content de vous revoir
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Connectez-vous pour gérer ou consulter vos documents certifiés.
          </p>

          <form onSubmit={(event) => void handleSubmit(event)} className="mt-7 space-y-4">
            <ErrorAlert message={error} onClose={() => setError(null)} />

            <div>
              <label htmlFor="email" className="label">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="email"
                  type="email"
                  className="input pl-10"
                  placeholder="vous@institution.test"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="label">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input px-10"
                  placeholder="••••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--muted)] hover:text-[var(--text)]"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? <Spinner size={16} /> : <Lock className="h-4 w-4" />}
              {submitting ? 'Log in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6">
            <Link to="/verify" className="link text-sm">
              Verify un document sans compte →
            </Link>
          </div>

          <details className="mt-8 rounded-xl border bg-[var(--surface-2)]/60 px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--text)]">
              Comptes de démonstration
            </summary>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
              Disponibles uniquement en local après l'exécution de la commande de seed.
            </p>
            <div className="mt-3 space-y-2">
              {demoAccounts.map((account) => (
                <div
                  key={account.email}
                  className="rounded-lg border bg-[var(--surface)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text)]">{account.role}</p>
                      <p className="truncate font-mono text-[11px] text-[var(--muted)]">
                        {account.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm shrink-0"
                      onClick={() => {
                        setEmail(account.email)
                        setPassword(account.password)
                        setError(null)
                      }}
                    >
                      Utiliser
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                    {account.description}
                  </p>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  )
}