import { Moon, ShieldCheck, Sun } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { roleHome } from '../lib/format'
import { useTheme } from '../lib/theme'

export function PublicHeader() {
  const { user } = useAuth()
  const { theme, toggleTheme } = useTheme()

  return (
    <header className="sticky top-0 z-30 border-b bg-[var(--surface)]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-accent text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <span className="font-heading text-base font-bold tracking-tight text-[var(--text)]">
            CertifyChain
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-1 sm:gap-2">
          <NavLink
            to="/verify"
            className={({ isActive }) =>
              `hidden rounded-lg px-3 py-2 text-sm font-medium sm:inline-flex ${
                isActive
                   ? 'bg-[var(--surface-2)] text-[var(--text)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`
            }
          >
            Verify a PDF
          </NavLink>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>
          {user ? (
            <Link to={roleHome(user.role)} className="btn btn-primary btn-sm">
              My space
            </Link>
          ) : (
            <Link to="/login" className="btn btn-secondary btn-sm">
              Log in
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}

const currentYear = new Date().getFullYear()

export function PublicFooter() {
  return (
    <footer className="border-t bg-[var(--surface)]">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-heading text-sm font-bold text-[var(--text)]">CertifyChain</p>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--muted)]">
            Educational academic certification prototype. Fictitious data, local Hardhat
            network, no official value.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
          <Link to="/verify" className="hover:text-[var(--text)]">
            Verification
          </Link>
          <Link to="/login" className="hover:text-[var(--text)]">
            Log in
          </Link>
          <span>{currentYear}</span>
        </div>
      </div>
    </footer>
  )
}