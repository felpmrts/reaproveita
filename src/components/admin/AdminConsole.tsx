'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ADMIN_RESOURCES, type AdminAction, type AdminPage, type AdminRecords, type AdminResource } from '@/types/admin';

const labels: Record<AdminResource, string> = {
  users: 'Usuários', establishments: 'Estabelecimentos', offers: 'Ofertas', audit: 'Auditoria',
};
const statusLabels = {
  PENDING: 'Pendente', APPROVED: 'Aprovado', REJECTED: 'Rejeitado', SUSPENDED: 'Suspenso',
  ACTIVE: 'Ativa', INACTIVE: 'Inativa', CLOSED: 'Encerrada', EXPIRED: 'Expirada',
};
const roleLabels = { ADMIN: 'Administrador', DONOR: 'Doador', RECEIVER: 'Receptor' };
const actionLabels: Record<AdminAction, string> = {
  APPROVE_ESTABLISHMENT: 'Aprovar', SUSPEND_ESTABLISHMENT: 'Suspender',
};
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50';

type Intervention = { establishment: AdminRecords['establishments']; action: AdminAction };
type Records = AdminRecords[AdminResource];

export function AdminConsole() {
  const [resource, setResource] = useState<AdminResource>('establishments');
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<AdminPage<Records> | null>(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [intervention, setIntervention] = useState<Intervention | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (intervention && !dialog.current?.open) dialog.current?.showModal();
  }, [intervention]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/admin/${resource}?page=${page}`, { signal: controller.signal });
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
  }, [resource, page, version]);

  function select(next: AdminResource) {
    if (next === resource) return;
    setResult(null);
    setLoadError('');
    setPage(1);
    setResource(next);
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

  function openIntervention(establishment: Intervention['establishment'], action: AdminAction) {
    setReason('');
    setActionError('');
    setIntervention({ establishment, action });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!intervention || saving || reason.trim().length < 3) return;
    setSaving(true);
    setActionError('');
    try {
      const { establishment, action } = intervention;
      const response = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentId: establishment.id, action, previousStatus: establishment.status, reason,
        }),
      });
      const body = await response.json();
      if (response.status === 409) reload();
      if (!response.ok) throw new Error(body.error?.message);
      setNotice(`${establishment.name}: ${statusLabels[body.data.newStatus as keyof typeof statusLabels]}. Intervenção registrada.`);
      dialog.current?.close();
      reload();
    } catch (error) {
      setActionError(error instanceof Error && error.message ? error.message : 'Falha ao executar a intervenção.');
    } finally {
      setSaving(false);
    }
  }

  const table = result && buildTable(resource, result.items, openIntervention);

  return (
    <section aria-labelledby="admin-console-title" className="mt-8">
      <h2 id="admin-console-title" className="text-lg font-bold text-slate-900">Console de moderação</h2>
      <div role="tablist" aria-label="Consultas administrativas" className="mt-3 flex flex-wrap gap-1 border-b border-slate-200">
        {ADMIN_RESOURCES.map((key) => (
          <button
            type="button" key={key} id={`admin-tab-${key}`} role="tab" aria-controls="admin-tab-panel"
            aria-selected={resource === key} tabIndex={resource === key ? 0 : -1}
            onClick={() => select(key)} onKeyDown={moveTab}
            className={`border-b-2 px-3 py-2 text-sm font-semibold ${resource === key
              ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
          >{labels[key]}</button>
        ))}
      </div>
      <p role="status" className="mt-3 text-sm text-emerald-800">{notice}</p>
      <div id="admin-tab-panel" role="tabpanel" aria-labelledby={`admin-tab-${resource}`} tabIndex={0} className="mt-3">
        {loadError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-700">{loadError}</p>
            <button type="button" onClick={reload} className={button}>Tentar novamente</button>
          </div>
        )}
        {!result && !loadError && <p role="status" className="text-sm text-slate-600">Carregando…</p>}
        {result && table && (
          <>
            {result.items.length === 0 ? (
              <p className="py-4 text-sm text-slate-600">Nenhum registro nesta página.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-slate-50">
                    <tr>{table.headers.map((header) => <th scope="col" key={header} className="px-3 py-2">{header}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {table.rows.map(({ id, cells }) => (
                      <tr key={id}>{cells.map((cell, index) => <td key={index} className="px-3 py-3 align-top">{cell}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(page > 1 || result.hasNext) && (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-600">
                <button type="button" className={button} disabled={page === 1} onClick={() => goTo(page - 1)}>Anterior</button>
                <span>Página {page}</span>
                <button type="button" className={button} disabled={!result.hasNext} onClick={() => goTo(page + 1)}>Próxima</button>
              </div>
            )}
          </>
        )}
      </div>
      <dialog
        ref={dialog} aria-labelledby="admin-intervention-title"
        onClose={() => setIntervention(null)} onCancel={(event) => { if (saving) event.preventDefault(); }}
        className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-6 shadow-xl backdrop:bg-slate-950/50"
      >
        {intervention && (
          <form onSubmit={submit} className="space-y-4">
            <h3 id="admin-intervention-title" className="text-lg font-bold text-slate-900">
              {actionLabels[intervention.action]} estabelecimento
            </h3>
            <p className="text-sm text-slate-700">
              <strong>{intervention.establishment.name}</strong>
              {intervention.action === 'SUSPEND_ESTABLISHMENT'
                ? ' ficará impedido de publicar ofertas e receber novas reservas.'
                : ' ficará habilitado a publicar ofertas.'}
            </p>
            <label className="block text-sm font-semibold text-slate-800">
              Motivo da intervenção
              <textarea
                autoFocus required minLength={3} maxLength={500} value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 block min-h-24 w-full rounded-lg border border-slate-300 p-2 font-normal"
              />
            </label>
            {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={button} disabled={saving} onClick={() => dialog.current?.close()}>Cancelar</button>
              <button type="submit" disabled={saving || reason.trim().length < 3}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {saving ? 'Salvando…' : actionLabels[intervention.action]}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}

function buildTable(resource: AdminResource, items: Records[], open: (est: Intervention['establishment'], action: AdminAction) => void) {
  switch (resource) {
    case 'users':
      return {
        headers: ['Nome', 'E-mail', 'Perfil', 'Situação'],
        rows: (items as AdminRecords['users'][]).map((item) => ({
          id: item.id, cells: [item.name, item.email, roleLabels[item.role], item.isActive ? 'Conta ativa' : 'Conta inativa'],
        })),
      };
    case 'establishments':
      return {
        headers: ['Estabelecimento', 'CNPJ', 'Localização', 'Validação', 'Intervenção'],
        rows: (items as AdminRecords['establishments'][]).map((item) => {
          const action = item.status === 'APPROVED' ? 'SUSPEND_ESTABLISHMENT' : 'APPROVE_ESTABLISHMENT';
          return {
            id: item.id,
            cells: [
              item.name, item.cnpj, `${item.city}/${item.state}`, statusLabels[item.status],
              <button key="intervention" type="button" className={button} onClick={() => open(item, action)}>
                {actionLabels[action]}
              </button>,
            ],
          };
        }),
      };
    case 'offers':
      return {
        headers: ['Oferta', 'Estabelecimento', 'Status do lote', 'Publicação'],
        rows: (items as AdminRecords['offers'][]).map((item) => ({
          id: item.id,
          cells: [item.name, item.establishmentName ?? '—', statusLabels[item.status], dateFormat.format(new Date(item.publishedAt))],
        })),
      };
    case 'audit':
      return {
        headers: ['Data', 'Estabelecimento', 'Alteração', 'Motivo', 'ID do administrador'],
        rows: (items as AdminRecords['audit'][]).map((item) => ({
          id: item.id, cells: [
            dateFormat.format(new Date(item.createdAt)), item.establishmentName,
            `${statusLabels[item.previousStatus]} → ${statusLabels[item.newStatus]}`, item.reason, item.actorId,
          ],
        })),
      };
  }
}
