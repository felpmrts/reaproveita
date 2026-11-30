import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck, ArrowLeft, LogOut } from 'lucide-react';
import { logoutUserAction } from '@/actions/auth.actions';
import { ForbiddenError, UnauthorizedError, requireRole } from '@/lib/rbac';
import { getAdminDashboardMetrics } from '@/repositories/food-batch.repository';
import { AdminConsole } from '@/components/admin/AdminConsole';

const numberFormat = new Intl.NumberFormat('pt-BR');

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

  const metrics = await getAdminDashboardMetrics();
  const indicators = [
    { label: 'Ofertas publicadas', value: metrics.publishedOffersCount },
    { label: 'Reservas registradas', value: metrics.reservationsCount },
    { label: 'Retiradas concluídas', value: metrics.completedReservationsCount },
    {
      label: 'Alimentos efetivamente resgatados',
      value: metrics.rescuedUnits,
      unit: metrics.rescuedUnits === 1 ? 'unidade' : 'unidades',
    },
  ];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para a Central
          </Link>

          <form action={logoutUserAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              Sair
            </button>
          </form>
        </div>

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
            Olá, <strong>{user.name}</strong>. Analise abaixo as solicitações de estabelecimentos
            pendentes, gerencie administradores e acompanhe a auditoria da plataforma.
          </p>

          <AdminConsole />

          <section aria-labelledby="indicadores-globais" className="mt-10 border-t border-slate-200 pt-8">
            <h2 id="indicadores-globais" className="font-semibold text-slate-900">
              Indicadores globais
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Totais de todos os estabelecimentos. O volume resgatado inclui apenas retiradas confirmadas.
            </p>
            <dl className="mt-3 grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {indicators.map(({ label, value, unit }) => (
                <div
                  key={label}
                  className={unit
                    ? 'rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950'
                    : 'rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-900'}
                >
                  <dt className="text-sm font-medium">{label}</dt>
                  <dd className="mt-2 text-3xl font-bold tabular-nums">
                    {numberFormat.format(value)}
                    {unit && <span className="ml-1 text-sm font-semibold">{unit}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
