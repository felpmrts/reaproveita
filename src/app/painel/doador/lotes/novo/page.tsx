import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FoodBatchForm } from '@/components/food-batches/FoodBatchForm';
import { ForbiddenError, requireRole, UnauthorizedError } from '@/lib/rbac';
import { getEstablishmentRepository } from '@/repositories/establishment.repository';
import { ArrowLeft } from 'lucide-react';

export default async function NewFoodBatchPage() {
  const donor = await requireRole(['DONOR']).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) redirect('/login');
    if (error instanceof ForbiddenError) redirect('/acesso-negado');
    throw error;
  });

  const ownedEstablishments = await getEstablishmentRepository().findByOwner(donor.id);
  const approvedEstablishments = ownedEstablishments
    .filter(({ status }) => status === 'APPROVED')
    .map(({ id, name }) => ({ id, name }));

  const rejectedEstablishment = ownedEstablishments.find(({ status }) => status === 'REJECTED');
  const pendingEstablishment = ownedEstablishments.find(({ status }) => status === 'PENDING');

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/painel/doador"
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao Painel do Doador
        </Link>
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Publicar lote de alimentos</h1>
          {approvedEstablishments.length > 0 ? (
            <FoodBatchForm establishments={approvedEstablishments} />
          ) : ownedEstablishments.length === 0 ? (
            <div className="mt-4 space-y-3 text-sm text-slate-700">
              <p>Você precisa cadastrar um estabelecimento e aguardar aprovação administrativa para publicar lotes.</p>
              <Link
                href="/painel/doador/estabelecimentos/novo"
                className="inline-flex rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Cadastrar estabelecimento
              </Link>
            </div>
          ) : rejectedEstablishment ? (
            <div className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p>
                O estabelecimento <strong>{rejectedEstablishment.name}</strong> foi rejeitado na validação
                {rejectedEstablishment.reviewNotes ? `: ${rejectedEstablishment.reviewNotes}` : '.'}
              </p>
              <Link
                href={`/painel/doador/estabelecimentos/${rejectedEstablishment.id}`}
                className="inline-flex rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                Corrigir e reenviar estabelecimento
              </Link>
            </div>
          ) : pendingEstablishment ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              O estabelecimento <strong>{pendingEstablishment.name}</strong> está em análise administrativa.
              Assim que for aprovado, você poderá publicar lotes por aqui.
            </p>
          ) : (
            <p className="mt-4 text-sm text-slate-700">
              Você precisa de um estabelecimento aprovado para publicar um lote.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
