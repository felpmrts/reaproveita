import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import { ForbiddenError, UnauthorizedError, requireRole } from '@/lib/rbac';
import { getCompletedFoodRescuedMetrics } from '@/services/reservation.service';
import { AdminConsole } from '@/components/admin/AdminConsole';

export const dynamic = 'force-dynamic';

export default async function PainelAdminPage() {
  let user;
  try {
    user = await requireRole(['ADMIN']);
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect('/login');
    if (error instanceof ForbiddenError) redirect('/acesso-negado');
    redirect('/');
  }

  const rescuedMetrics = await getCompletedFoodRescuedMetrics();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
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
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Acesso Exclusivo: Administrador (ADMIN)
              </span>
              <h1 className="text-2xl font-bold text-slate-900">Painel Administrativo</h1>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-600">
            Olá, <strong>{user.name}</strong>. Você está autenticado no console administrativo para
            auditoria e governança da plataforma.
          </p>

          <section
            aria-label="Indicadores globais de alimentos resgatados"
            className="mt-6 grid gap-3 sm:grid-cols-2"
          >
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Alimentos efetivamente resgatados
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-950">
                {rescuedMetrics.rescuedUnits}{' '}
                <span className="text-sm font-semibold">
                  {rescuedMetrics.rescuedUnits === 1 ? 'unidade' : 'unidades'}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">
                Retiradas presenciais confirmadas
              </p>
              <p className="mt-1 text-2xl font-bold text-sky-950">
                {rescuedMetrics.completedReservationsCount}
              </p>
            </div>
          </section>

          <AdminConsole />
        </div>
      </div>
    </main>
  );
}
