import {
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { EmptyState } from '../components/EmptyState'
import { ErrorAlert, SuccessAlert } from '../components/ErrorAlert'
import { HashText } from '../components/HashText'
import { Modal } from '../components/Modal'
import { PageHeader } from '../components/PageHeader'
import { Pagination } from '../components/Pagination'
import { Spinner } from '../components/Spinner'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDate, ROLE_LABELS } from '../lib/format'
import type {
  BlockkchainActionResult,
  Organization,
  Paginated,
  Role,
  User,
} from '../lib/types'

const PAGE_SIZE = 10

interface UserForm {
  email: string
  full_name: string
  role: Role
  organization_id: string
  password: string
  is_active: boolean
}

const emptyForm: UserForm = {
  email: '',
  full_name: '',
  role: 'STUDENT',
  organization_id: '',
  password: '',
  is_active: true,
}

function roleBadge(role: Role): string {
  switch (role) {
    case 'ADMIN':
      return 'bg-violet-50 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20'
    case 'ISSUER':
      return 'bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20'
    default:
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
  }
}

export function UsersPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  const [data, setData] = useState<Paginated<User> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [page, setPage] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)

  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [organizationsLoading, setOrganizationsLoading] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [form, setForm] = useState<UserForm>(emptyForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [actionError, setActionError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionTx, setActionTx] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    params.set('page', String(page + 1))
    params.set('page_size', String(PAGE_SIZE))
    if (search.trim()) params.set('search', search.trim())
    if (roleFilter) params.set('role', roleFilter)

    setLoading(true)
    api
      .get<Paginated<User>>(`/users/?${params.toString()}`)
      .then((response) => {
        if (active) {
          setData(response)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [search, roleFilter, page, refreshKey])

  useEffect(() => {
    if (!isAdmin) return
    let active = true
    setOrganizationsLoading(true)
    api
      .get<Paginated<Organization>>('/organizations/?page_size=100')
      .then((response) => {
        if (active) setOrganizations(response.results)
      })
      .catch(() => {
        if (active) setOrganizations([])
      })
      .finally(() => {
        if (active) setOrganizationsLoading(false)
      })
    return () => {
      active = false
    }
  }, [isAdmin])

  if (!user) return null

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = (target: User) => {
    setEditing(target)
    setForm({
      email: target.email,
      full_name: target.full_name,
      role: target.role,
      organization_id: target.organization ? String(target.organization.id) : '',
      password: '',
      is_active: target.is_active,
    })
    setFormError(null)
    setModalOpen(true)
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const fullName = form.full_name.trim()
    if (fullName.length < 3) {
      setFormError('Le nom complet doit contenir au moins 3 caractères.')
      return
    }

    if (editing) {
      const payload = {
        full_name: fullName,
        organization_id: form.organization_id ? Number(form.organization_id) : null,
        is_active: form.is_active,
      }
      setSaving(true)
      try {
        await api.patch<User>(`/users/${editing.id}/`, payload)
        setActionMessage(`Utilisateur « ${fullName} » mis à jour.`)
        setActionError(null)
        setActionTx(null)
        setModalOpen(false)
        setRefreshKey((value) => value + 1)
      } catch (err) {
        setFormError(errorMessage(err))
      } finally {
        setSaving(false)
      }
      return
    }

    if (!form.email.trim()) {
      setFormError('L’adresse e-mail est obligatoire.')
      return
    }
    if (form.role !== 'ADMIN' && !form.organization_id) {
      setFormError('Une organisation est requise pour ce rôle.')
      return
    }
    if (form.password.length < 10) {
      setFormError('Le mot de passe doit contenir au moins 10 caractères.')
      return
    }

    const payload = {
      email: form.email.trim().toLowerCase(),
      full_name: fullName,
      role: form.role,
      organization_id: form.role === 'ADMIN' ? null : Number(form.organization_id),
      password: form.password,
    }

    setSaving(true)
    try {
      await api.post<User>('/users/', payload)
      setActionMessage(`Utilisateur « ${fullName} » créé.`)
      setActionError(null)
      setActionTx(null)
      setModalOpen(false)
      setPage(0)
      setRefreshKey((value) => value + 1)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDeactivate = async (target: User) => {
    if (!window.confirm(`Deactivate le compte de ${target.full_name} (${target.email}) `)) {
      return
    }
    setBusyAction(`${target.id}:deactivate`)
    setActionError(null)
    setActionMessage(null)
    setActionTx(null)
    try {
      await api.delete(`/users/${target.id}/`)
      setActionMessage(`Le compte de ${target.full_name} a été désactivé.`)
      setRefreshKey((value) => value + 1)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  const handleIssuerAction = async (target: User, authorize: boolean) => {
    if (
      !authorize &&
      !window.confirm(
        `Retirer l’adresse de l’organisation de ${target.full_name} des émetteurs autorisés on-chain `,
      )
    ) {
      return
    }
    const key = `${target.id}:${authorize ? 'authorize' : 'remove'}`
    setBusyAction(key)
    setActionError(null)
    setActionMessage(null)
    setActionTx(null)
    try {
      const response = await api.post<BlockkchainActionResult>(
        `/users/${target.id}/${authorize ? 'authorize-issuer' : 'remove-issuer'}/`,
      )
      setActionMessage(response.detail)
      setActionTx(response.tx_hash ?? null)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Users"
        description={
          isAdmin
            ? 'Manage administrator, issuer, and student accounts, and on-chain issuer authorizations.'
            : 'View students linked to your organization.'
        }
        actions={
          isAdmin ? (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              New user
            </button>
          ) : null
        }
      />

      <SuccessAlert message={actionMessage}>
        {actionTx ? (
          <div className="mt-2">
            <p className="text-xs">Transaction :</p>
            <HashText value={actionTx} label="le hash de transaction" />
          </div>
        ) : null}
      </SuccessAlert>
      <ErrorAlert message={actionError} onClose={() => setActionError(null)} />
      <ErrorAlert message={error} onClose={() => setError(null)} />

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input pl-10"
            placeholder="Search par nom ou e-mail…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            aria-label="Search un utilisateur"
          />
        </div>
        {isAdmin ? (
          <select
            className="select sm:w-48"
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value)
              setPage(0)
            }}
            aria-label="Filter par rôle"
          >
            <option value="">All les rôles</option>
            <option value="ADMIN">Administrator</option>
            <option value="ISSUER">Issuer</option>
            <option value="STUDENT">Étudiant</option>
          </select>
        ) : null}
        <p className="text-sm text-[var(--muted)]">
          {data ? `${data.count} user(s)` : 'Loading...'}
        </p>
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
            <Spinner className="text-primary" />
            Chargement des utilisateurs…
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search ? 'Aucun utilisateur ne correspond' : 'Aucun utilisateur'}
            description={
              search
                ? 'Try another name or email address.'
                : 'Créez un premier compte pour votre organisation.'
            }
            action={
              isAdmin && !search ? (
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Create user
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Utilisateur</th>
                    <th>Rôle</th>
                    <th>Organization</th>
                    <th>Status</th>
                    <th>Inscrit le</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((target) => {
                    const deactivateBusy = busyAction === `${target.id}:deactivate`
                    const authorizeBusy = busyAction === `${target.id}:authorize`
                    const removeBusy = busyAction === `${target.id}:remove`
                    return (
                      <tr key={target.id} className="table-row-hover">
                        <td>
                          <p className="font-semibold text-[var(--text)]">{target.full_name}</p>
                          <p className="text-[11px] text-[var(--muted)]">{target.email}</p>
                          {target.is_staff ? (
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                              Staff
                            </p>
                          ) : null}
                        </td>
                        <td>
                          <span className={`badge ${roleBadge(target.role)}`}>
                            {target.role_label ?? ROLE_LABELS[target.role]}
                          </span>
                        </td>
                        <td>
                          <p className="text-sm text-[var(--text)]">
                            {target.organization?.name ?? '-'}
                          </p>
                          {target.organization ? (
                            <p className="font-mono text-[11px] text-[var(--muted)]">
                              {target.organization.code}
                            </p>
                          ) : null}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              target.is_active
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
                                : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
                            }`}
                          >
                            {target.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-sm text-[var(--muted)]">
                          {formatDate(target.date_joined)}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isAdmin ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openEdit(target)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                {target.role === 'ISSUER' ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => void handleIssuerAction(target, true)}
                                      disabled={authorizeBusy || removeBusy}
                                      title="Autoriser l’organisation de cet émetteur on-chain"
                                    >
                                      {authorizeBusy ? (
                                        <Spinner size={13} />
                                      ) : (
                                        <UserCheck className="h-3.5 w-3.5" />
                                      )}
                                      Autoriser
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm text-red-600 hover:text-red-700 dark:text-red-400"
                                      onClick={() => void handleIssuerAction(target, false)}
                                      disabled={authorizeBusy || removeBusy}
                                      title="Retirer l’organisation de cet émetteur on-chain"
                                    >
                                      {removeBusy ? (
                                        <Spinner size={13} />
                                      ) : (
                                        <UserX className="h-3.5 w-3.5" />
                                      )}
                                      Retirer
                                    </button>
                                  </>
                                ) : null}
                                {target.id !== user?.id && target.is_active ? (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm text-red-600 hover:text-red-700 dark:text-red-400"
                                    onClick={() => void handleDeactivate(target)}
                                    disabled={deactivateBusy}
                                  >
                                    {deactivateBusy ? (
                                      <Spinner size={13} />
                                    ) : (
                                      <UserX className="h-3.5 w-3.5" />
                                    )}
                                    Deactivate
                                  </button>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-xs text-[var(--muted)]">Lecture seule</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              count={data.count}
              onPageChange={setPage}
              disabled={loading}
            />
          </>
        )}
      </div>

      <div className="rounded-xl border border-dashed px-4 py-4 text-xs leading-relaxed text-[var(--muted)]">
        <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
        Passwords are validated by Django (length, complexity, common passwords).
        On-chain authorization applies to the organization's signing address, not the user account itself.
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit user' : 'New user'}
        description={
          editing
              ? 'Role and email address cannot be changed.'
              : 'The account can sign in immediately with the chosen password.'
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="user-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? <Spinner size={16} /> : <ShieldCheck className="h-4 w-4" />}
              {editing ? 'Save' : 'Create'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={(event) => void handleSave(event)} className="space-y-4">
          <ErrorAlert message={formError} onClose={() => setFormError(null)} />

          <div>
            <label htmlFor="user-email" className="label">
              Email address
            </label>
            <input
              id="user-email"
              type="email"
              className="input"
              placeholder="prenom.nom@institution.test"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              disabled={Boolean(editing)}
              required
            />
          </div>

          <div>
            <label htmlFor="user-name" className="label">
              Full name
            </label>
            <input
              id="user-name"
              className="input"
              placeholder="Prénom Name"
              value={form.full_name}
              onChange={(event) =>
                setForm((current) => ({ ...current, full_name: event.target.value }))
              }
              maxLength={160}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="user-role" className="label">
                Rôle
              </label>
              <select
                id="user-role"
                className="select"
                value={form.role}
                onChange={(event) => {
                  const role = event.target.value as Role
                  setForm((current) => ({
                    ...current,
                    role,
                    organization_id: role === 'ADMIN' ? '' : current.organization_id,
                  }))
                }}
                disabled={Boolean(editing)}
              >
                <option value="ADMIN">Administrator</option>
                <option value="ISSUER">Issuer</option>
                <option value="STUDENT">Étudiant</option>
              </select>
            </div>

            <div>
              <label htmlFor="user-org" className="label">
                Organization
              </label>
              <select
                id="user-org"
                className="select"
                value={form.organization_id}
                onChange={(event) =>
                  setForm((current) => ({ ...current, organization_id: event.target.value }))
                }
                disabled={form.role === 'ADMIN' || organizationsLoading}
              >
                <option value="">Aucune</option>
                {organizations.map((organization) => (
                  <option key={organization.id} value={String(organization.id)}>
                    {organization.name} ({organization.code})
                  </option>
                ))}
              </select>
              {form.role !== 'ADMIN' && organizations.length === 0 && isAdmin ? (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  Créez d’abord une organisation.
                </p>
              ) : null}
            </div>
          </div>

          {!editing ? (
            <div>
              <label htmlFor="user-password" className="label">
                Password initial
              </label>
              <input
                id="user-password"
                type="password"
                className="input"
                placeholder="Au moins 10 caractères"
                value={form.password}
                onChange={(event) =>
                  setForm((current) => ({ ...current, password: event.target.value }))
                }
                autoComplete="new-password"
                minLength={10}
                required
              />
              <p className="mt-1 text-xs text-[var(--muted)]">
                Évitez les mots de passe courants, entièrement numériques ou trop similaires à
                l’e-mail.
              </p>
            </div>
          ) : (
            <label className="flex items-center gap-2.5 rounded-lg border bg-[var(--surface-2)]/60 px-3 py-2.5">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-[var(--border)] text-primary focus:ring-primary"
                checked={form.is_active}
                onChange={(event) =>
                  setForm((current) => ({ ...current, is_active: event.target.checked }))
                }
              />
              <span className="text-sm text-[var(--text)]">Compte actif</span>
            </label>
          )}
        </form>
      </Modal>
    </div>
  )
}