'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { formatCnpj, formatPhone, formatZipCode } from '@/lib/input-masks';
import {
  ADMIN_RESOURCES,
  type AdminAction,
  type AdminAuditRecord,
  type AdminPage,
  type AdminRecords,
  type AdminResource,
  type AdminRoleAuditEntry,
} from '@/types/admin';
import type { EstablishmentStatus } from '@/types/establishment';
import type { UserRole } from '@/types/user';

const labels: Record<AdminResource, string> = {
  users: 'Usuários',
  establishments: 'Estabelecimentos',
  offers: 'Ofertas',
  audit: 'Auditoria',
};

const statusLabels = {
  PENDING: 'Pendente',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  SUSPENDED: 'Suspenso',
  ACTIVE: 'Ativa',
  INACTIVE: 'Inativa',
  CLOSED: 'Encerrada',
  EXPIRED: 'Expirada',
} as const;

const statusFilterOptions: ReadonlyArray<{ value: 'ALL' | EstablishmentStatus; label: string }> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'PENDING', label: 'Pendentes' },
  { value: 'APPROVED', label: 'Aprovados' },
  { value: 'REJECTED', label: 'Rejeitados' },
  { value: 'SUSPENDED', label: 'Suspensos' },
];

const statusBadgeClasses: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-red-100 text-red-900',
  SUSPENDED: 'bg-slate-200 text-slate-800',
  ACTIVE: 'bg-emerald-100 text-emerald-900',
  INACTIVE: 'bg-slate-200 text-slate-800',
  CLOSED: 'bg-slate-200 text-slate-800',
  EXPIRED: 'bg-amber-100 text-amber-900',
};

const roleLabels: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  DONOR: 'Doador',
  RECEIVER: 'Receptor',
};

const actionLabels: Record<AdminAction, string> = {
  APPROVE_ESTABLISHMENT: 'Aprovar',
  REJECT_ESTABLISHMENT: 'Rejeitar',
  SUSPEND_ESTABLISHMENT: 'Suspender',
};

const actionDescription: Record<AdminAction, string> = {
  APPROVE_ESTABLISHMENT: ' ficará habilitado a publicar ofertas.',
  REJECT_ESTABLISHMENT: ' será marcado como rejeitado e o doador poderá corrigir e reenviar o cadastro.',
  SUSPEND_ESTABLISHMENT: ' ficará impedido de publicar ofertas e receber novas reservas.',
};

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const button =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50';

type Records = AdminRecords[AdminResource];
type ModalState =
  | { kind: 'intervention'; establishment: AdminRecords['establishments']; action: AdminAction }
  | { kind: 'details'; establishment: AdminRecords['establishments'] }
  | { kind: 'role'; user: AdminRecords['users']; mode: 'PROMOTE' | 'DEMOTE' }
  | null;

function isRoleAuditEntry(entry: AdminAuditRecord): entry is AdminRoleAuditEntry {
  return 'targetUserId' in entry;
}

function getAvailableEstablishmentActions(status: EstablishmentStatus): AdminAction[] {
  if (status === 'PENDING') return ['APPROVE_ESTABLISHMENT', 'REJECT_ESTABLISHMENT'];
  if (status === 'APPROVED') return ['SUSPEND_ESTABLISHMENT'];
  return ['APPROVE_ESTABLISHMENT'];
}

export function AdminConsole() {
  const [resource, setResource] = useState<AdminResource>('establishments');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EstablishmentStatus>('ALL');
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<AdminPage<Records> | null>(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [reason, setReason] = useState('');
  const [demoteRole, setDemoteRole] = useState<'DONOR' | 'RECEIVER'>('DONOR');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal();
  }, [modal]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const filterQuery =
          resource === 'establishments' && statusFilter !== 'ALL' ? `&status=${statusFilter}` : '';
        const response = await fetch(`/api/admin/${resource}?page=${page}${filterQuery}`, {
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.message);
        if (!controller.signal.aborted) setResult(body.data);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error && error.message ? error.message : 'Falha ao carregar os dados.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [resource, statusFilter, page, version]);

  function select(next: AdminResource) {
    if (next === resource) return;
    setResult(null);
    setLoadError('');
    setPage(1);
    setResource(next);
  }

  function changeStatusFilter(next: 'ALL' | EstablishmentStatus) {
    if (next === statusFilter) return;
    setResult(null);
    setLoadError('');
    setPage(1);
    setStatusFilter(next);
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    const index = ADMIN_RESOURCES.indexOf(resource);
    const last = ADMIN_RESOURCES.length - 1;
    const positions: Record<string, number> = {
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const next = ADMIN_RESOURCES[positions[event.key]];
    if (!next) return;
    event.preventDefault();
    select(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  }

  function reload() {
    setResult(null);
    setLoadError('');
    refresh((current) => current + 1);
  }

  function goTo(next: number) {
    setResult(null);
    setLoadError('');
    setPage(next);
  }

  function openIntervention(establishment: AdminRecords['establishments'], action: AdminAction) {
    setReason('');
    setActionError('');
    setModal({ kind: 'intervention', establishment, action });
  }

  function openDetails(establishment: AdminRecords['establishments']) {
    setActionError('');
    setModal({ kind: 'details', establishment });
  }

  function openRoleModal(user: AdminRecords['users'], mode: 'PROMOTE' | 'DEMOTE') {
    setReason('');
    setDemoteRole('DONOR');
    setActionError('');
    setModal({ kind: 'role', user, mode });
  }

  async function submitIntervention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal || modal.kind !== 'intervention' || saving || reason.trim().length < 3) return;
    setSaving(true);
    setActionError('');
    try {
      const { establishment, action } = modal;
      const response = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentId: establishment.id,
          action,
          previousStatus: establishment.status,
          reason,
        }),
      });
      const body = await response.json();
      if (response.status === 409) reload();
      if (!response.ok) throw new Error(body.error?.message);
      setNotice(
        `${establishment.name}: ${statusLabels[body.data.newStatus as keyof typeof statusLabels]}. Intervenção registrada.`
      );
      dialog.current?.close();
      reload();
    } catch (error) {
      setActionError(error instanceof Error && error.message ? error.message : 'Falha ao executar a intervenção.');
    } finally {
      setSaving(false);
    }
  }

  async function submitRoleChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal || modal.kind !== 'role' || saving || reason.trim().length < 3) return;
    setSaving(true);
    setActionError('');
    try {
      const targetRole: UserRole = modal.mode === 'PROMOTE' ? 'ADMIN' : demoteRole;
      const response = await fetch(`/api/admin/users/${modal.user.id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: targetRole, reason }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message);
      setNotice(`${modal.user.name}: perfil alterado para ${roleLabels[targetRole]}.`);
      dialog.current?.close();
      reload();
    } catch (error) {
      setActionError(
        error instanceof Error && error.message ? error.message : 'Falha ao alterar o perfil do usuário.'
      );
    } finally {
      setSaving(false);
    }
  }

  const table =
    result &&
    buildTable(resource, result, {
      openIntervention,
      openDetails,
      openRoleModal,
    });

  const modalTitle =
    modal?.kind === 'intervention'
      ? `${actionLabels[modal.action]} estabelecimento`
      : modal?.kind === 'details'
        ? `Detalhes: ${modal.establishment.name}`
        : modal?.kind === 'role'
          ? modal.mode === 'PROMOTE'
            ? 'Promover a administrador'
            : 'Rebaixar administrador'
          : undefined;

  return (
    <section aria-labelledby="admin-console-title" className="mt-8">
      <h2 id="admin-console-title" className="text-lg font-bold text-slate-900">
        Console de moderação
      </h2>
      <div
        role="tablist"
        aria-label="Consultas administrativas"
        className="mt-3 flex flex-wrap gap-1 border-b border-slate-200"
      >
        {ADMIN_RESOURCES.map((key) => (
          <button
            type="button"
            key={key}
            id={`admin-tab-${key}`}
            role="tab"
            aria-controls="admin-tab-panel"
            aria-selected={resource === key}
            tabIndex={resource === key ? 0 : -1}
            onClick={() => select(key)}
            onKeyDown={moveTab}
            className={`border-b-2 px-3 py-2 text-sm font-semibold ${
              resource === key
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {labels[key]}
          </button>
        ))}
      </div>

      <p role="status" className="mt-3 text-sm text-emerald-800">
        {notice}
      </p>

      <div
        id="admin-tab-panel"
        role="tabpanel"
        aria-labelledby={`admin-tab-${resource}`}
        tabIndex={0}
        className="mt-3"
      >
        {resource === 'establishments' && typeof result?.pendingCount === 'number' && result.pendingCount > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span>
              <strong>
                {result.pendingCount === 1
                  ? '1 estabelecimento aguardando validação'
                  : `${result.pendingCount} estabelecimentos aguardando validação`}
              </strong>{' '}
              para liberar a publicação de lotes.
            </span>
            {statusFilter !== 'PENDING' && (
              <button
                type="button"
                onClick={() => changeStatusFilter('PENDING')}
                className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900"
              >
                Ver apenas pendentes
              </button>
            )}
          </div>
        )}

        {resource === 'establishments' && (
          <div
            role="group"
            aria-label="Filtrar estabelecimentos por status"
            className="mb-3 flex flex-wrap items-center gap-2"
          >
            {statusFilterOptions.map((option) => {
              const active = statusFilter === option.value;
              const pendingBadge =
                option.value === 'PENDING' && typeof result?.pendingCount === 'number'
                  ? ` (${result.pendingCount})`
                  : '';
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeStatusFilter(option.value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-emerald-700 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {option.label}
                  {pendingBadge}
                </button>
              );
            })}
          </div>
        )}

        {loadError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-700">
              {loadError}
            </p>
            <button type="button" onClick={reload} className={button}>
              Tentar novamente
            </button>
          </div>
        )}

        {!result && !loadError && (
          <p role="status" className="text-sm text-slate-600">
            Carregando…
          </p>
        )}

        {result && table && (
          <>
            {result.items.length === 0 ? (
              <p className="py-4 text-sm text-slate-600">Nenhum registro nesta página.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-slate-50">
                    <tr>
                      {table.headers.map((header) => (
                        <th scope="col" key={header} className="px-3 py-2">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {table.rows.map(({ id, cells }) => (
                      <tr key={id}>
                        {cells.map((cell, index) => (
                          <td key={index} className="px-3 py-3 align-top">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(page > 1 || result.hasNext) && (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-600">
                <button
                  type="button"
                  className={button}
                  disabled={page === 1}
                  onClick={() => goTo(page - 1)}
                >
                  Anterior
                </button>
                <span>Página {page}</span>
                <button
                  type="button"
                  className={button}
                  disabled={!result.hasNext}
                  onClick={() => goTo(page + 1)}
                >
                  Próxima
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <dialog
        ref={dialog}
        aria-labelledby={modalTitle ? 'admin-modal-title' : undefined}
        onClose={() => setModal(null)}
        onCancel={(event) => {
          if (saving) event.preventDefault();
        }}
        className="w-[calc(100%-2rem)] max-w-lg rounded-2xl p-6 shadow-xl backdrop:bg-slate-950/50"
      >
        {modal?.kind === 'intervention' && (
          <form onSubmit={submitIntervention} className="space-y-4">
            <h3 id="admin-modal-title" className="text-lg font-bold text-slate-900">
              {actionLabels[modal.action]} estabelecimento
            </h3>
            <p className="text-sm text-slate-700">
              <strong>{modal.establishment.name}</strong>
              {actionDescription[modal.action]}
            </p>
            <label className="block text-sm font-semibold text-slate-800">
              Motivo da intervenção
              <textarea
                autoFocus
                required
                minLength={3}
                maxLength={500}
                value={reason}
                placeholder="Ex.: Cadastro conferido e aprovado pela equipe."
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 block min-h-24 w-full rounded-lg border border-slate-300 p-2 font-normal"
              />
            </label>
            {actionError && (
              <p role="alert" className="text-sm text-red-700">
                {actionError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={button}
                disabled={saving}
                onClick={() => dialog.current?.close()}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || reason.trim().length < 3}
                className={`rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                  modal.action === 'REJECT_ESTABLISHMENT'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {saving ? 'Salvando…' : actionLabels[modal.action]}
              </button>
            </div>
          </form>
        )}

        {modal?.kind === 'details' && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="admin-modal-title" className="text-lg font-bold text-slate-900">
                  {modal.establishment.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">ID: {modal.establishment.id}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  statusBadgeClasses[modal.establishment.status] ?? 'bg-slate-100 text-slate-800'
                }`}
              >
                {statusLabels[modal.establishment.status]}
              </span>
            </div>

            <dl className="grid gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">CNPJ</dt>
                <dd>{formatCnpj(modal.establishment.cnpj)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">Telefone</dt>
                <dd>{modal.establishment.phone ? formatPhone(modal.establishment.phone) : 'Não informado'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase text-slate-500">E-mail</dt>
                <dd>{modal.establishment.email ?? 'Não informado'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold uppercase text-slate-500">Endereço</dt>
                <dd>
                  {modal.establishment.street
                    ? `${modal.establishment.street}, ${modal.establishment.number ?? 's/n'}${
                        modal.establishment.complement ? ` (${modal.establishment.complement})` : ''
                      } — ${modal.establishment.neighborhood ?? ''}, ${modal.establishment.city}/${modal.establishment.state}${
                        modal.establishment.zipCode ? ` · CEP ${formatZipCode(modal.establishment.zipCode)}` : ''
                      }`
                    : `${modal.establishment.city}/${modal.establishment.state}`}
                </dd>
              </div>
              {modal.establishment.latitude != null && modal.establishment.longitude != null && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase text-slate-500">Localização</dt>
                  <dd>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${modal.establishment.latitude}&mlon=${modal.establishment.longitude}#map=16/${modal.establishment.latitude}/${modal.establishment.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      Ver coordenadas no OpenStreetMap ({modal.establishment.latitude}, {modal.establishment.longitude})
                    </a>
                  </dd>
                </div>
              )}
              {modal.establishment.reviewNotes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase text-slate-500">Última justificativa</dt>
                  <dd className="text-slate-900">{modal.establishment.reviewNotes}</dd>
                </div>
              )}
            </dl>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={button}
                onClick={() => dialog.current?.close()}
              >
                Fechar
              </button>
              {getAvailableEstablishmentActions(modal.establishment.status).map((action) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => openIntervention(modal.establishment, action)}
                  className={
                    action === 'APPROVE_ESTABLISHMENT'
                      ? 'rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800'
                      : button
                  }
                >
                  {actionLabels[action]}
                </button>
              ))}
            </div>
          </div>
        )}

        {modal?.kind === 'role' && (
          <form onSubmit={submitRoleChange} className="space-y-4">
            <h3 id="admin-modal-title" className="text-lg font-bold text-slate-900">
              {modal.mode === 'PROMOTE' ? 'Promover a administrador' : 'Rebaixar administrador'}
            </h3>
            <p className="text-sm text-slate-700">
              <strong>{modal.user.name}</strong> ({modal.user.email})
              {modal.mode === 'PROMOTE'
                ? ' passará a ter acesso total ao painel administrativo.'
                : ' deixará de ter permissões administrativas.'}
            </p>
            {modal.mode === 'DEMOTE' && (
              <label className="block text-sm font-semibold text-slate-800">
                Novo perfil
                <select
                  value={demoteRole}
                  onChange={(event) => setDemoteRole(event.target.value as 'DONOR' | 'RECEIVER')}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 font-normal"
                >
                  <option value="DONOR">Doador</option>
                  <option value="RECEIVER">Receptor</option>
                </select>
              </label>
            )}
            <label className="block text-sm font-semibold text-slate-800">
              Motivo da alteração
              <textarea
                autoFocus
                required
                minLength={3}
                maxLength={500}
                value={reason}
                placeholder="Ex.: Promoção para apoiar a moderação regional."
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 block min-h-24 w-full rounded-lg border border-slate-300 p-2 font-normal"
              />
            </label>
            {actionError && (
              <p role="alert" className="text-sm text-red-700">
                {actionError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={button}
                disabled={saving}
                onClick={() => dialog.current?.close()}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || reason.trim().length < 3}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {saving
                  ? 'Salvando…'
                  : modal.mode === 'PROMOTE'
                    ? 'Confirmar promoção'
                    : 'Confirmar rebaixamento'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}

function buildTable(
  resource: AdminResource,
  result: AdminPage<Records>,
  handlers: {
    openIntervention: (est: AdminRecords['establishments'], action: AdminAction) => void;
    openDetails: (est: AdminRecords['establishments']) => void;
    openRoleModal: (user: AdminRecords['users'], mode: 'PROMOTE' | 'DEMOTE') => void;
  }
) {
  switch (resource) {
    case 'users':
      return {
        headers: ['Nome', 'E-mail', 'Perfil', 'Situação', 'Gerenciar acesso'],
        rows: (result.items as AdminRecords['users'][]).map((item) => {
          const isPrimary = Boolean(result.primaryAdminId && item.id === result.primaryAdminId);
          const isSelf = Boolean(result.currentAdminId && item.id === result.currentAdminId);
          return {
            id: item.id,
            cells: [
              item.name,
              item.email,
              <div key="role" className="flex flex-wrap items-center gap-1.5">
                <span>{roleLabels[item.role]}</span>
                {isPrimary && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                    Principal
                  </span>
                )}
              </div>,
              item.isActive ? 'Conta ativa' : 'Conta inativa',
              item.role === 'ADMIN' ? (
                isPrimary ? (
                  <span key="protected" className="text-xs font-semibold text-slate-600">
                    ADM principal protegido
                  </span>
                ) : isSelf ? (
                  <span key="self" className="text-xs text-slate-500">
                    Sua conta
                  </span>
                ) : (
                  <button
                    key="demote"
                    type="button"
                    className={button}
                    onClick={() => handlers.openRoleModal(item, 'DEMOTE')}
                  >
                    Rebaixar
                  </button>
                )
              ) : (
                <button
                  key="promote"
                  type="button"
                  className={button}
                  onClick={() => handlers.openRoleModal(item, 'PROMOTE')}
                >
                  Promover a ADM
                </button>
              ),
            ],
          };
        }),
      };

    case 'establishments':
      return {
        headers: ['Estabelecimento', 'CNPJ', 'Localização', 'Validação', 'Intervenção'],
        rows: (result.items as AdminRecords['establishments'][]).map((item) => {
          const actions = getAvailableEstablishmentActions(item.status);
          return {
            id: item.id,
            cells: [
              item.name,
              formatCnpj(item.cnpj),
              `${item.city}/${item.state}`,
              <div key="status" className="space-y-1">
                <span
                  className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    statusBadgeClasses[item.status] ?? 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {statusLabels[item.status]}
                </span>
                {item.reviewNotes && (
                  <p className="max-w-xs text-xs text-slate-600">Motivo: {item.reviewNotes}</p>
                )}
              </div>,
              <div key="actions" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  onClick={() => handlers.openDetails(item)}
                >
                  Detalhes
                </button>
                {actions.map((action) => (
                  <button
                    key={action}
                    type="button"
                    className={button}
                    onClick={() => handlers.openIntervention(item, action)}
                  >
                    {actionLabels[action]}
                  </button>
                ))}
              </div>,
            ],
          };
        }),
      };

    case 'offers':
      return {
        headers: ['Oferta', 'Estabelecimento', 'Status do lote', 'Publicação'],
        rows: (result.items as AdminRecords['offers'][]).map((item) => ({
          id: item.id,
          cells: [
            item.name,
            item.establishmentName ?? '—',
            statusLabels[item.status],
            dateFormat.format(new Date(item.publishedAt)),
          ],
        })),
      };

    case 'audit':
      return {
        headers: ['Data', 'Registro', 'Alteração', 'Motivo', 'ID do administrador'],
        rows: (result.items as AdminRecords['audit'][]).map((item) => ({
          id: item.id,
          cells: isRoleAuditEntry(item)
            ? [
                dateFormat.format(new Date(item.createdAt)),
                `${item.targetUserName} (${item.targetUserEmail})`,
                `${roleLabels[item.previousRole]} → ${roleLabels[item.newRole]}`,
                item.reason,
                item.actorId,
              ]
            : [
                dateFormat.format(new Date(item.createdAt)),
                item.establishmentName,
                `${statusLabels[item.previousStatus]} → ${statusLabels[item.newStatus]}`,
                item.reason,
                item.actorId,
              ],
        })),
      };
  }
}
