'use client';

import { useEffect, useState } from 'react';
import { Package, Bookmark, CheckCircle2, TrendingUp } from 'lucide-react';

interface DashboardMetrics {
  published: number;
  reserved: number;
  rescued: number;
}

export function DonorDashboard() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/donor/dashboard')
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setMetrics(json.data);
      })
      .catch((err) => console.error('Erro ao buscar dashboard', err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-sm text-slate-500">Carregando indicadores...</div>;
  if (!metrics) return null;

  return (
    <section aria-label="Dashboard de Impacto" className="mb-8 space-y-4">
      <div className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-emerald-700" />
        <h2 className="text-lg font-bold text-slate-900">Seu Impacto Social</h2>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {/* Card: Publicado */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3 text-slate-500 mb-2">
            <Package className="h-5 w-5" />
            <h3 className="text-sm font-semibold">Total Publicado</h3>
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {metrics.published} <span className="text-base font-medium text-slate-500">un.</span>
          </p>
        </div>

        {/* Card: Reservado */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
          <div className="flex items-center gap-3 text-amber-700 mb-2">
            <Bookmark className="h-5 w-5" />
            <h3 className="text-sm font-semibold">Em Reserva</h3>
          </div>
          <p className="text-3xl font-bold text-amber-900">
            {metrics.reserved} <span className="text-base font-medium text-amber-700">un.</span>
          </p>
        </div>

        {/* Card: Resgatado */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
          <div className="flex items-center gap-3 text-emerald-700 mb-2">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-sm font-semibold">Efetivamente Resgatado</h3>
          </div>
          <p className="text-3xl font-bold text-emerald-900">
            {metrics.rescued} <span className="text-base font-medium text-emerald-700">un.</span>
          </p>
        </div>
      </div>
    </section>
  );
}