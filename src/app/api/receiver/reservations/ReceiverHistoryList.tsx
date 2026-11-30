'use client';

import { formatDateTime } from '@/components/food-batches/food-batch-format';
import type { ReceiverReservationDetails } from '@/types/reservation';
import { CheckCircle2, XCircle, Clock, Package } from 'lucide-react';

const STATUS_META: Record<string, { label: string; badgeClass: string; icon: any }> = {
  COMPLETED: {
    label: 'Concluída',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    icon: CheckCircle2,
  },
  CANCELLED: {
    label: 'Cancelada',
    badgeClass: 'border-red-200 bg-red-50 text-red-800',
    icon: XCircle,
  },
  EXPIRED: {
    label: 'Expirada',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: Clock,
  },
};

export function ReceiverHistoryList({ history }: { history: ReceiverReservationDetails[] }) {
  if (history.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
        <Package className="mx-auto h-8 w-8 text-slate-400 mb-2" />
        <p className="text-slate-600 text-sm">Você ainda não possui histórico de operações.</p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      <ul className="space-y-3">
        {history.map((res) => {
          const statusInfo = STATUS_META[res.status] || STATUS_META.CANCELLED;
          const StatusIcon = statusInfo.icon;

          return (
            <li key={res.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{res.batchTitle}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-sm text-slate-600">
                      {res.quantity} {res.quantity === 1 ? 'unidade' : 'unidades'}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-slate-500">
                    {res.establishment?.name || 'Estabelecimento indisponível'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 font-mono">
                    Código: {res.id}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusInfo.badgeClass}`}>
                    <StatusIcon className="h-3 w-3" />
                    {statusInfo.label}
                  </span>
                </div>
              </div>

              {/* Linha do tempo da operação */}
              <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2 border border-slate-100">
                <div>
                  <span className="font-semibold text-slate-800 block">Data da Reserva:</span>
                  <span className="text-slate-600">{res.createdAt ? formatDateTime(res.createdAt) : 'Não informada'}</span>
                </div>

                {res.status === 'COMPLETED' && (
                  <div>
                    <span className="font-semibold text-slate-800 block">Data do Resgate:</span>
                    <span className="text-slate-600">Retirado no estabelecimento</span>
                  </div>
                )}

                {res.status === 'CANCELLED' && (
                  <div>
                    <span className="font-semibold text-slate-800 block">Data do Cancelamento:</span>
                    <span className="text-slate-600">{res.cancelledAt ? formatDateTime(res.cancelledAt) : 'Não informada'}</span>
                  </div>
                )}

                {res.status !== 'CANCELLED' && res.pickupStartsAt && res.pickupEndsAt && (
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-slate-800 block">Janela de Retirada (Brasília):</span>
                    <span className="text-slate-600">
                      {formatDateTime(res.pickupStartsAt)} até {formatDateTime(res.pickupEndsAt)}
                    </span>
                  </div>
                )}
              </div>

              {res.cancellationReason && (
                <div className="mt-3 rounded-md border-l-2 border-red-300 bg-red-50/50 p-2 text-xs text-slate-700">
                  <span className="font-semibold">Motivo do Cancelamento:</span> {res.cancellationReason}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}