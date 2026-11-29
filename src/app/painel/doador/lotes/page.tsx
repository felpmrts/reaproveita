import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ManageFoodBatchForm } from '@/components/food-batches/ManageFoodBatchForm';
import { ForbiddenError, requireRole, UnauthorizedError } from '@/lib/rbac';
import { listDonorFoodBatches } from '@/repositories/food-batch.repository';

export default async function DonorOffersPage() {
  const donor = await requireRole(['DONOR']).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) redirect('/login');
    if (error instanceof ForbiddenError) redirect('/acesso-negado');
    throw error;
  });
  const offers = await listDonorFoodBatches(donor.id);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl">

        {/* Link de voltar */}
        <Link
          href="/painel/doador"
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao Painel do Doador
        </Link>

        {/* Card Branco (igual ao da tela de publicar) */}
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          {/* Cabeçalho com Título e Botão */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <h1 className="text-2xl font-bold text-slate-900">Minhas ofertas</h1>
            <Link
              href="/painel/doador/lotes/novo"
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
            >
              Publicar lote
            </Link>
          </div>

          {/* Lista ou Estado Vazio */}
          {offers.length === 0 ? (
            <p className="mt-6 text-sm text-slate-600">
              Você ainda não publicou ofertas.
            </p>
          ) : (
            <ul className="mt-6 space-y-4">
              {offers.map((offer) => (
                <li key={offer.id}>
                  <ManageFoodBatchForm offer={offer} />
                </li>
              ))}
            </ul>
          )}

        </div>
      </div>
    </main>
  );
}
