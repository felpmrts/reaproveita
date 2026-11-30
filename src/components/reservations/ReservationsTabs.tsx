'use client';

import { useState, useEffect } from 'react';
import { ReceiverReservationsList } from './ReceiverReservationsList';
import { ReceiverHistoryList } from './ReceiverHistoryList';
import type { ReceiverReservationDetails } from '@/types/reservation';

export function ReservationsTabs({ initialReservations }: { initialReservations: ReceiverReservationDetails[] }) {
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');
  const [activeData, setActiveData] = useState<ReceiverReservationDetails[]>(initialReservations);
  const [historyData, setHistoryData] = useState<ReceiverReservationDetails[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Busca o histórico apenas quando o usuário clicar na aba
  useEffect(() => {
    if (activeTab === 'history' && historyData.length === 0) {
      setLoadingHistory(true);
      fetch('/api/receiver/reservations?type=history')
        .then((res) => res.json())
        .then((json) => {
          if (json.success) setHistoryData(json.data);
        })
        .catch((err) => console.error('Erro ao buscar histórico', err))
        .finally(() => setLoadingHistory(false));
    }
  }, [activeTab, historyData.length]);

  return (
    <div>
      {/* Menu de Abas */}
      <div className="flex gap-4 border-b border-slate-200 mb-6">
        <button
          onClick={() => setActiveTab('active')}
          className={`pb-2 px-1 font-semibold text-sm transition-colors ${
            activeTab === 'active'
              ? 'border-b-2 border-emerald-600 text-emerald-700'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Reservas Ativas
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`pb-2 px-1 font-semibold text-sm transition-colors ${
            activeTab === 'history'
              ? 'border-b-2 border-emerald-600 text-emerald-700'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Histórico de Operações
        </button>
      </div>

      {/* Conteúdo da Aba */}
      <div>
        {activeTab === 'active' ? (
          <ReceiverReservationsList initialReservations={activeData} />
        ) : loadingHistory ? (
          <p className="text-sm text-slate-500 text-center py-8">Carregando histórico...</p>
        ) : (
          <ReceiverHistoryList history={historyData} />
        )}
      </div>
    </div>
  );
}