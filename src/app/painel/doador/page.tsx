import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Store, ArrowLeft, ShieldCheck, Plus, ClipboardList, ArrowRight } from 'lucide-react';
import { ForbiddenError, UnauthorizedError, requireRole } from '@/lib/rbac';
import { getEstablishmentRepository } from '@/repositories/establishment.repository';
import { listDonorReceivedReservations } from '@/services/reservation.service';
import { DonorDashboard } from '@/components/donor/DonorDashboard';
import type { EstablishmentStatus } from '@/types/establishment';

export const dynamic = 'force-dynamic';

const establishmentStatusLabels: Record<EstablishmentStatus, string> = {
  PENDING: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  SUSPENDED: 'Suspenso',
};

const establishmentStatusClasses: Record<EstablishmentStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-red-100 text-red-900',
  SUSPENDED: 'bg-slate-200 text-slate-800',
};

export default async function PainelDoadorPage() {
  let user;
  try {
    user = await requireRole(['DONOR']);
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect('/login');
    if (error instanceof ForbiddenError) redirect('/acesso-negado');
    redirect('/');
  }

  const [establishments, reservationsData] = await Promise.all([
    getEstablishmentRepository().findByOwner(user.id),
    listDonorReceivedReservations(user),
  ]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para a Central
        </Link>

        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Store className="h-5 w-5" />
            </span>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Acesso Exclusivo: Doador
              </span>
              <h1 className="text-2xl font-bold text-slate-900">Painel do Doador</h1>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-600">
            Olá, <strong>{user.name}</strong>. Aqui você gerencia apenas os estabelecimentos
            comerciais aos quais sua conta está vinculada.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link href="/painel/doador/lotes/novo" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-700">
              <Plus className="h-4 w-4" />Publicar lote
            </Link>
            <Link href="/painel/doador/lotes" className="inline-flex h-9 items-center rounded-lg border border-emerald-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
              Minhas ofertas
            </Link>
            <Link href="/painel/doador/reservas" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
              <ClipboardList className="h-4 w-4" />
              Reservas recebidas ({reservationsData.summary.active} ativas)
            </Link>
          </div>

          <div className="mt-8">
            <DonorDashboard />
          </div>

          <section className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-emerald-950">
                  Operação de Retiradas — Reservas Recebidas
                </h2>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {reservationsData.summary.active}{' '}
                  {reservationsData.summary.active === 1 ? 'reserva ativa' : 'reservas ativas'}{' '}
                  ({reservationsData.summary.activeUnits}{' '}
                  {reservationsData.summary.activeUnits === 1 ? 'unidade' : 'unidades'} para
                  separar) · <strong>{reservationsData.summary.rescuedUnits}</strong>{' '}
                  {reservationsData.summary.rescuedUnits === 1
                    ? 'alimento resgatado'
                    : 'alimentos resgatados'}{' '}
                  ({reservationsData.summary.completed}{' '}
                  {reservationsData.summary.completed === 1
                    ? 'retirada concluída'
                    : 'retiradas concluídas'}
                  ).
                </p>
              </div>
              <Link
                href="/painel/doador/reservas"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Gerenciar reservas
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-800">
                Estabelecimentos Vinculados ({establishments.length})
              </h2>
              <Link href="/painel/doador/estabelecimentos/novo" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                <Plus className="h-3.5 w-3.5" />Cadastrar estabelecimento
              </Link>
            </div>
            {establishments.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">
                Nenhum estabelecimento vinculado ao seu identificador ({user.id}) até o momento.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {establishments.map((est) => (
                  <li
                    key={est.id}
                    className="rounded-lg bg-white px-3 py-3 text-sm shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-900">
                        <strong>{est.name}</strong> ·{' '}
                        <Link href={`/painel/doador/estabelecimentos/${est.id}`} className="font-medium text-emerald-700 hover:underline">
                          {est.status === 'REJECTED' ? 'Corrigir e reenviar' : 'Gerenciar'}
                        </Link>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{est.city} - {est.state}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${establishmentStatusClasses[est.status]}`}>
                          {establishmentStatusLabels[est.status]}
                        </span>
                      </div>
                    </div>
                    {est.status === 'PENDING' && (
                      <p className="mt-1.5 text-xs text-amber-800">
                        Cadastro aguardando validação de um administrador para liberar a publicação de lotes.
                      </p>
                    )}
                    {est.status === 'REJECTED' && (
                      <p className="mt-1.5 text-xs text-red-700">
                        Cadastro rejeitado{est.reviewNotes ? `: ${est.reviewNotes}` : '.'} Atualize os dados para reenviar à análise.
                      </p>
                    )}
                    {est.status === 'SUSPENDED' && (
                      <p className="mt-1.5 text-xs text-slate-700">
                        Estabelecimento suspenso{est.reviewNotes ? `: ${est.reviewNotes}` : '.'}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
