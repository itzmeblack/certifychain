import {
  ArrowRight,
  BadgeCheck,
  Blocks,
  Building2,
  Check,
  Eye,
  FileText,
  Fingerprint,
  GraduationCap,
  Lock,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PublicFooter, PublicHeader } from '../components/PublicHeader'
import { useAuth } from '../lib/auth'
import { roleHome } from '../lib/format'

const steps = [
  {
    icon: UploadCloud,
    title: 'L’émetteur dépose le PDF',
    text: 'Le serveur vérifie la signature PDF, calcule l’empreinte SHA-256 et ne conserve jamais le fichier.',
  },
  {
    icon: Fingerprint,
    title: 'L’empreinte est ancrée',
    text: 'L’émetteur autorisé signe une transaction qui inscrit l’empreinte et son adresse dans le registre.',
  },
  {
    icon: Eye,
    title: 'Le public vérifie',
    text: 'N’importe qui téléverse le PDF reçu : la même empreinte prouve que le fichier correspond.',
  },
]

const guarantees = [
  'Le fichier téléversé correspond exactement à l’empreinte enregistrée on-chain.',
  'L’émetteur de la certification était autorisé au moment de l’émission.',
  'Une révocation est visible publiquement et horodatée.',
  'Les PDF et données personnelles ne sont pas écrits dans la blockchain.',
]

const limits = [
  'CertifyChain ne prouve pas la véracité académique du contenu.',
  'Ce prototype utilise un réseau local et des fictitious data.',
  'La consultation par référence ne prouve pas l’intégrité d’un fichier.',
  'Une clé privée compromise invalide la confiance dans l’émetteur.',
]

export function LandingPage() {
  const { user } = useAuth()
  const primaryHref = user ? roleHome(user.role) : '/login'
  const primaryLabel = user ? 'Open my space' : 'Sign in'

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <PublicHeader />

      <main className="flex-1">
        <section className="relative overflow-hidden border-b bg-[var(--sidebar)]">
          <div className="pointer-events-none absolute inset-0 bg-grid opacity-30" />
          <div className="pointer-events-none absolute -left-32 top-0 h-96 w-96 rounded-full bg-primary/25 blur-3xl" />
          <div className="pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-accent/15 blur-3xl" />

          <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                <ShieldCheck className="h-3.5 w-3.5" />
                Educational prototype
              </p>
              <h1 className="mt-5 font-heading text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
                Le diplôme devient
                <span className="text-accent"> vérifiable</span>.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--sidebar-text)]">
                CertifyChain relie un document PDF à une empreinte SHA-256 inscrite dans un registre
                blockchain. La vérification est publique, rapide et ne nécessite aucun compte.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/verify" className="btn btn-primary">
                  <ShieldCheck className="h-4 w-4" />
                  Verify un document
                </Link>
                <Link
                  to={primaryHref}
                  className="btn border border-white/15 bg-white/5 text-white hover:bg-white/10"
                >
                  {primaryLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <p className="mt-6 max-w-lg text-xs leading-relaxed text-white/40">
                Données fictives · Local Hardhat network · Aucune valeur officielle. Les PDF ne sont
                jamais stockés côté serveur.
              </p>
            </div>

            <div className="relative">
              <div className="rounded-2xl border border-white/10 bg-[var(--surface)] p-6 shadow-2xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <FileText className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[var(--text)]">Parcours de preuve</p>
                      <p className="text-[11px] text-[var(--muted)]">Du fichier à la vérification</p>
                    </div>
                  </div>
                  <span className="badge bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20">
                    <Check className="h-3.5 w-3.5" />
                    Vérifiable
                  </span>
                </div>

                <div className="mt-6 space-y-3">
                  {[
                    {
                      icon: FileText,
                      label: 'Document PDF',
                      value: 'Diplôme, attestation ou relevé',
                    },
                    {
                      icon: Fingerprint,
                      label: 'Fingerprint SHA-256',
                      value: 'Calculée à partir du fichier exact',
                    },
                    {
                      icon: Blocks,
                      label: 'Registre blockchain',
                      value: 'Issuer, date, statut et révocation',
                    },
                  ].map((item, index) => (
                    <div key={item.label} className="relative flex items-center gap-3">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)] text-primary">
                        <item.icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 rounded-lg border bg-[var(--surface-2)]/60 px-3 py-2">
                        <p className="text-xs font-semibold text-[var(--text)]">{item.label}</p>
                        <p className="truncate text-[11px] text-[var(--muted)]">{item.value}</p>
                      </div>
                      {index < 2 ? (
                        <span className="absolute -bottom-2 left-[17px] h-2 w-px bg-[var(--border)]" />
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                  Le fichier téléversé est comparé à l’empreinte enregistrée. Aucun contenu n’est
                  publié.
                </div>
              </div>

              <div className="absolute -bottom-5 -left-4 hidden rounded-xl border bg-[var(--surface)] px-4 py-3 shadow-lg sm:block">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-primary" />
                  <span className="text-xs font-semibold text-[var(--text)]">
                    Zéro stockage de PDF
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              Comment ça marche
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
              Trois étapes, une preuve contrôlable
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
              Le mécanisme est volontairement simple : une empreinte, une transaction, une
              vérification. La confiance vient de la cohérence entre les trois.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <div key={step.title} className="card p-6">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <step.icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs text-[var(--muted)]">0{index + 1}</span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-[var(--text)]">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y bg-[var(--surface)]">
          <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-16 sm:px-6 lg:grid-cols-2">
            <div className="card border-emerald-200/60 p-6 dark:border-emerald-500/20">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <BadgeCheck className="h-5 w-5" />
                </span>
                <h2 className="font-heading text-xl font-bold text-[var(--text)]">
                  Ce que le système garantit
                </h2>
              </div>
              <ul className="mt-5 space-y-3">
                {guarantees.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-[var(--muted)]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="card border-amber-200/60 p-6 dark:border-amber-500/20">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  <X className="h-5 w-5" />
                </span>
                <h2 className="font-heading text-xl font-bold text-[var(--text)]">
                  Ce qu’il ne garantit pas
                </h2>
              </div>
              <ul className="mt-5 space-y-3">
                {limits.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-[var(--muted)]">
                    <X className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: Building2,
                title: 'Établissements',
                text: 'Émettre des certificats, suivre les statuts et révoquer un document en cas d’erreur.',
              },
              {
                icon: GraduationCap,
                title: 'Étudiants',
                text: 'Retrouver les documents certifiés à son nom et partager une preuve vérifiable.',
              },
              {
                icon: ShieldCheck,
                title: 'Public',
                text: 'Verify a PDF reçu sans compte, sans installation et sans divulguer son contenu.',
              },
            ].map((item) => (
              <div key={item.title} className="card p-6">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-2)] text-primary">
                  <item.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-[var(--text)]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{item.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 overflow-hidden rounded-2xl border bg-[var(--sidebar)] px-6 py-10 text-center sm:px-10">
            <div className="mx-auto max-w-2xl">
              <h2 className="font-heading text-2xl font-bold text-white sm:text-3xl">
                Vérifiez un document en quelques secondes
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--sidebar-text)]">
                Déposez un PDF : CertifyChain calcule son empreinte et interroge le registre local.
                Aucun fichier n’est conservé.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link to="/verify" className="btn btn-primary">
                  <ShieldCheck className="h-4 w-4" />
                  Verify a PDF
                </Link>
                <Link
                  to={primaryHref}
                  className="btn border border-white/15 bg-white/5 text-white hover:bg-white/10"
                >
                  {primaryLabel}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}