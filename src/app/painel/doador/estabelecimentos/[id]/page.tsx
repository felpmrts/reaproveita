import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { EstablishmentForm } from '@/components/establishments/EstablishmentForm';
import { ForbiddenError, requireRole, UnauthorizedError } from '@/lib/rbac';
import { getEstablishmentRepository } from '@/repositories/establishment.repository';
import type { EstablishmentStatus } from '@/types/establishment';
import { ArrowLeft } from 'lucide-react';

const statusLabels: Record<EstablishmentStatus, string> = {
  PENDING: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  SUSPENDED: 'Suspenso',
};

const statusClasses: Record<EstablishmentStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-red-100 text-red-900',
  SUSPENDED: 'bg-slate-200 text-slate-800',
};

export default async function ManageEstablishmentPage({ params }: { params: { id: string } }) {
  const user = await requireRole(['DONOR']).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) redirect('/login');
    if (error instanceof ForbiddenError) redirect('/acesso-negado');
    throw error;
  });

  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(params.id)) notFound();
  const establishment = await getEstablishmentRepository().findById(params.id);
  if (!establishment) notFound();
  if (establishment.ownerId !== user.id) redirect('/acesso-negado');

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link href="/painel/doador" className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
          <ArrowLeft className="h-4 w-4" />
          Voltar ao Painel do Doador
        </Link>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Gerenciar estabelecimento</h1>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClasses[establishment.status]}`}>
              Status: {statusLabels[establishment.status]}
            </span>
          </div>
          {establishment.reviewNotes && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <strong>Observação da moderação:</strong> {establishment.reviewNotes}
            </div>
          )}
          <section className="my-6 rounded-xl bg-slate-50 p-4">
            <h2 className="font-semibold text-slate-900">Responsáveis vinculados</h2>
            <ul className="mt-2 text-sm text-slate-700">
              <li>{user.name} (titular)</li>
            </ul>
          </section>
          <EstablishmentForm establishment={establishment} />
        </div>
      </div>
    </main>
  );
}
