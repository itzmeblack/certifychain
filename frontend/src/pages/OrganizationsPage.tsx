import {
  Building2,
  Info,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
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
import type {
  BlockkchainActionResult,
  Organization,
  Paginated,
} from '../lib/types'

const PAGE_SIZE = 10
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/

interface OrganizationForm {
  name: string
  code: string
  signing_address: string
  is_active: boolean
}

const emptyForm: OrganizationForm = {
  name: '',
  code: '',
  signing_address: '',
  is_active: true,
}

export function OrganizationsPage() {
  const [data, setData] = useState<Paginated<Organization> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Organization | null>(null)
  const [form, setForm] = useState<OrganizationForm>(emptyForm)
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

    setLoading(true)
    api
      .get<Paginated<Organization>>(`/organizations/?${params.toString()}`)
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
  }, [search, page, refreshKey])

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = (organization: Organization) => {
    setEditing(organization)
    setForm({
      name: organization.name,
      code: organization.code,
      signing_address: organization.signing_address,
      is_active: organization.is_active,
    })
    setFormError(null)
    setModalOpen(true)
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const name = form.name.trim()
    const code = form.code.trim()
    const address = form.signing_address.trim()
    if (name.length < 2) {
      setFormError('Le nom doit contenir au moins 2 caractères.')
      return
    }
    if (code.length < 2) {
      setFormError('Le code doit contenir au moins 2 caractères.')
      return
    }
    if (address && !ADDRESS_RE.test(address)) {
      setFormError('Adresse Ethereum invalide : 0x suivi de 40 caractères hexadécimaux.')
      return
    }

    const payload = {
      name,
      code,
      signing_address: address,
      is_active: form.is_active,
    }

    setSaving(true)
    try {
      if (editing) {
        await api.patch<Organization>(`/organizations/${editing.id}/`, payload)
        setActionMessage(`Organization « ${name} » mise à jour.`)
      } else {
        await api.post<Organization>('/organizations/', payload)
        setActionMessage(`Organization « ${name} » créée.`)
      }
      setActionError(null)
      setActionTx(null)
      setModalOpen(false)
      setRefreshKey((value) => value + 1)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleIssuerAction = async (organization: Organization, authorize: boolean) => {
    if (!organization.signing_address) {
      setActionError('Renseignez d’abord une adresse de signature pour cette organisation.')
      return
    }
    if (
      !authorize &&
      !window.confirm(
        `Retirer l’adresse ${organization.signing_address} des émetteurs autorisés on-chain  Les certificats existants restent valides.`,
      )
    ) {
      return
    }

    const key = `${organization.id}:${authorize ? 'authorize' : 'remove'}`
    setBusyAction(key)
    setActionError(null)
    setActionMessage(null)
    setActionTx(null)
    try {
      const response = await api.post<BlockkchainActionResult>(
        `/organizations/${organization.id}/${authorize ? 'authorize-issuer' : 'remove-issuer'}/`,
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
        title="Organizations"
        description="Gérez les établissements émetteurs, leur adresse de signature et leur autorisation dans le registre."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nouvelle organisation
          </button>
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
            placeholder="Search par nom, code ou adresse…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            aria-label="Search une organisation"
          />
        </div>
        <p className="text-sm text-[var(--muted)]">
          {data ? `${data.count} organisation(s)` : 'Chargement…'}
        </p>
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
            <Spinner className="text-primary" />
            Chargement des organisations…
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={search ? 'Aucune organisation ne correspond' : 'Aucune organisation'}
            description={
              search
                ? 'Essayez un autre nom, code ou adresse.'
                : 'Créez un établissement émetteur pour commencer à certifier des documents.'
            }
            action={
              !search ? (
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Create une organisation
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
                    <th>Organization</th>
                    <th>Signing address</th>
                    <th className="text-center">Users</th>
                    <th className="text-center">Documents</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((organization) => {
                    const authorizeBusy = busyAction === `${organization.id}:authorize`
                    const removeBusy = busyAction === `${organization.id}:remove`
                    return (
                      <tr key={organization.id} className="table-row-hover">
                        <td>
                          <p className="font-semibold text-[var(--text)]">{organization.name}</p>
                          <p className="font-mono text-[11px] text-[var(--muted)]">
                            {organization.code}
                          </p>
                        </td>
                        <td>
                          {organization.signing_address ? (
                            <HashText
                              value={organization.signing_address}
                              label="l’adresse de signature"
                            />
                          ) : (
                            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                              Non configurée
                            </span>
                          )}
                        </td>
                        <td className="text-center font-mono text-sm">{organization.user_count}</td>
                        <td className="text-center font-mono text-sm">{organization.document_count}</td>
                        <td>
                          <span
                            className={`badge ${
                              organization.is_active
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
                                : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
                            }`}
                          >
                            {organization.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEdit(organization)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleIssuerAction(organization, true)}
                              disabled={!organization.signing_address || authorizeBusy || removeBusy}
                              title="Autoriser l’adresse de signature on-chain"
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
                              onClick={() => void handleIssuerAction(organization, false)}
                              disabled={!organization.signing_address || authorizeBusy || removeBusy}
                              title="Retirer l’adresse de signature on-chain"
                            >
                              {removeBusy ? <Spinner size={13} /> : <UserX className="h-3.5 w-3.5" />}
                              Retirer
                            </button>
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
        <Info className="mr-1 inline h-3.5 w-3.5" />
        L’adresse de signature doit correspondre à la clé privée configurée sur le serveur. Seul un
        administrateur peut autoriser ou retirer un émetteur dans le registre.
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit l’organisation' : 'Nouvelle organisation'}
        description={
          editing
            ? 'Les modifications sont locales. L’autorisation on-chain est une action séparée.'
            : 'Créez un établissement émetteur. Vous pourrez l’autoriser on-chain ensuite.'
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
              form="organization-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? <Spinner size={16} /> : <ShieldCheck className="h-4 w-4" />}
              {editing ? 'Save' : 'Create'}
            </button>
          </>
        }
      >
        <form id="organization-form" onSubmit={(event) => void handleSave(event)} className="space-y-4">
          <ErrorAlert message={formError} onClose={() => setFormError(null)} />
          <div>
            <label htmlFor="org-name" className="label">
              Name de l’établissement
            </label>
            <input
              id="org-name"
              className="input"
              placeholder="Ex. : Institut National des Sciences Appliquées"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              maxLength={160}
              required
            />
          </div>
          <div>
            <label htmlFor="org-code" className="label">
              Code court
            </label>
            <input
              id="org-code"
              className="input font-mono uppercase"
              placeholder="Ex. : INSA"
              value={form.code}
              onChange={(event) =>
                setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))
              }
              maxLength={32}
              required
            />
          </div>
          <div>
            <label htmlFor="org-address" className="label">
              Adresse Ethereum de signature
            </label>
            <input
              id="org-address"
              className="input font-mono"
              placeholder="0x… (optionnel)"
              value={form.signing_address}
              onChange={(event) =>
                setForm((current) => ({ ...current, signing_address: event.target.value }))
              }
              maxLength={42}
            />
            <p className="mt-1 text-xs text-[var(--muted)]">
              Obligatoire pour autoriser l’organisation à certifier on-chain.
            </p>
          </div>
          <label className="flex items-center gap-2.5 rounded-lg border bg-[var(--surface-2)]/60 px-3 py-2.5">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-[var(--border)] text-primary focus:ring-primary"
              checked={form.is_active}
              onChange={(event) =>
                setForm((current) => ({ ...current, is_active: event.target.checked }))
              }
            />
            <span className="text-sm text-[var(--text)]">Organization active</span>
          </label>
        </form>
      </Modal>
    </div>
  )
}