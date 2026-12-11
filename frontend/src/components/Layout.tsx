import {
  BadgeCheck,
  Blocks,
  Building2,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ApiError, api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { roleHome, ROLE_LABELS } from '../lib/format'
import { useTheme } from '../lib/theme'
import type { HealthResponse, Role } from '../lib/types'
import { Spinner } from './Spinner'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  roles: Role[]
}

const navigation: { label: string; items: NavItem[] }[] = [
  {
    label: 'Pilotage',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'ISSUER'] },
      { to: '/student', label: 'My space', icon: GraduationCap, roles: ['STUDENT'] },
      { to: '/documents', label: 'Documents', icon: FileText, roles: ['ADMIN', 'ISSUER', 'STUDENT'] },
      { to: '/certify', label: 'Certify a PDF', icon: BadgeCheck, roles: ['ISSUER'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/organizations', label: 'Organizations', icon: Building2, roles: ['ADMIN'] },
      { to: '/users', label: 'Users', icon: Users, roles: ['ADMIN', 'ISSUER'] },
      { to: '/audit', label: "Audit log", icon: History, roles: ['ADMIN', 'ISSUER'] },
    ],
  },
  {
    label: 'Confiance',
    items: [
      { to: '/verify', label: 'Verify a PDF', icon: ShieldCheck, roles: ['ADMIN', 'ISSUER', 'STUDENT'] },
      { to: '/explorer', label: 'Blockkchain explorer', icon: Blocks, roles: ['ADMIN', 'ISSUER', 'STUDENT'] },
    ],
  },
  {
    label: 'Compte',
    items: [{ to: '/settings', label: 'Settings', icon: Settings, roles: ['ADMIN', 'ISSUER', 'STUDENT'] }],
  },
]

const allItems = navigation.flatMap((group) => group.items)

function initials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return email.slice(0, 2).toUpperCase()
}

export function Layout() {
  const { user, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [serviceHealth, setServiceHealth] = useState<Partial<HealthResponse> | null>(null)

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    let active = true
    const load = () => {
      api.get<HealthResponse>('/health/ready/')
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 503 &&
              error.payload && typeof error.payload === 'object' &&
              'status' in error.payload && error.payload.status === 'degraded') {
            return error.payload as HealthResponse
          }
          throw error
        })
        .then((data) => {
          if (active) setServiceHealth(data)
        })
        .catch(() => {
          if (active) setServiceHealth({ status: 'degraded' })
        })
    }
    load()
    const id = window.setInterval(load, 30000)
    return () => {
      active = false
      window.clearInterval(id)
    }
  }, [])

  const currentItem = [...allItems]
    .sort((a, b) => b.to.length ?? a.to.length)
    .find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  if (!user) return null

  const home = roleHome(user.role)
  const roleLabel = user.role_label || ROLE_LABELS[user.role]

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-[var(--sidebar)] transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        <div className="flex items-center justify-between px-5 py-5">
          <Link to={home} className="flex min-w-0 items-center gap-3" onClick={() => setSidebarOpen(false)}>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-white shadow-lg shadow-primary/30">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-heading text-base font-bold leading-tight text-white">
                CertifyChain
              </span>
              <span className="block text-[11px] text-[var(--sidebar-text)]">
                Verifiable certification
              </span>
            </span>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1.5 text-[var(--sidebar-text)] hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fermer la navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-5 mb-2 flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--sidebar-text)]">
            Prototype · fictitious data
          </span>
        </div>

        <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
          {navigation.map((group) => {
            const items = group.items.filter((item) => item.roles.includes(user.role))
            if (items.length === 0) return null
            return (
              <div key={group.label}>
                <p className="px-3 pb-2 pt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon
                    return (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.to === '/dashboard' || item.to === '/student'}
                          className={({ isActive }) =>
                            `sidebar-link relative ${isActive ? 'sidebar-link-active' : ''}`
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </nav>

        <div className="border-t border-white/10 px-5 py-4">
          <p className="text-xs font-medium text-[var(--sidebar-text)]">Local Hardhat network · 31337</p>
          <p className="mt-1 text-[11px] leading-relaxed text-white/30">
            No official value. PDFs are never stored on the server.
          </p>
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-[var(--surface)]/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            type="button"
            className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Ouvrir la navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="hidden text-sm font-semibold text-[var(--text)] sm:block">
              {currentItem?.label ?? 'CertifyChain'}
            </p>
            <p className="truncate text-xs text-[var(--muted)] sm:hidden">CertifyChain</p>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </button>

          <div className="hidden h-8 w-px bg-[var(--border)] sm:block" />

          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              {initials(user.full_name, user.email)}
            </span>
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-sm font-semibold leading-tight text-[var(--text)]">
                {user.full_name}
              </p>
              <p className="truncate text-[11px] text-[var(--muted)]">{roleLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="btn btn-secondary btn-sm ml-1"
            title="Log out"
          >
            {loggingOut ? <Spinner size={14} /> : <LogOut className="h-4 w-4" />}
            <span className="hidden sm:inline">Log out</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {serviceHealth && serviceHealth.status !== 'ok' ? (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-100">
              <p className="font-semibold">Service dégradé — certaines actions blockchain peuvent être indisponibles.</p>
              {serviceHealth.warnings?.length ? (
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
                  {serviceHealth.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : serviceHealth.blockchain?.error ? (
                <p className="mt-1 text-xs">{serviceHealth.blockchain.error}</p>
              ) : null}
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>
    </div>
  )
}