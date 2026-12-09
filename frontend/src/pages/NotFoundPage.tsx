import { ArrowLeft, Compass, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { roleHome } from '../lib/format'

export function NotFoundPage() {
  const { user } = useAuth()

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-4 py-12">
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-accent text-white shadow-lg shadow-primary/30">
        <ShieldCheck className="h-7 w-7" />
      </span>
      <p className="mt-6 font-mono text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight text-[var(--text)]">
        Cette page n’existe pas
      </h1>
      <p className="mt-3 max-w-md text-center text-sm leading-relaxed text-[var(--muted)]">
        La page demandée a peut-être été déplacée, ou l’adresse est incorrecte.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn btn-secondary">
          <ArrowLeft className="h-4 w-4" />
          Accueil
        </Link>
        {user ? (
          <Link to={roleHome(user.role)} className="btn btn-primary">
            <Compass className="h-4 w-4" />
            My space
          </Link>
        ) : (
          <Link to="/login" className="btn btn-primary">
            <Compass className="h-4 w-4" />
            Sign in
          </Link>
        )}
      </div>
    </div>
  )
}