import { describe, it, expect } from 'vitest';

// Essa função replica exatamente a lógica que colocamos dentro do GET
// das rotas do Receptor e do Doador.
function filterReservations(reservations: any[], type: string | null) {
  if (type === 'history') {
    return reservations.filter((res) => res.status !== 'ACTIVE');
  } else if (type === 'active') {
    return reservations.filter((res) => res.status === 'ACTIVE');
  }
  return reservations;
}

describe('ST20 - Filtro de Histórico de Operações', () => {
  // Criamos dados falsos (mocks) para testar a regra
  const mockReservations = [
    { id: '1', batchTitle: 'Lote A', status: 'ACTIVE' },
    { id: '2', batchTitle: 'Lote B', status: 'COMPLETED' },
    { id: '3', batchTitle: 'Lote C', status: 'CANCELLED' },
    { id: '4', batchTitle: 'Lote D', status: 'ACTIVE' },
  ];

  it('deve retornar apenas as reservas ATIVAS quando type=active', () => {
    const result = filterReservations(mockReservations, 'active');

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('1');
    expect(result[1].id).toBe('4');
    expect(result.every((r) => r.status === 'ACTIVE')).toBe(true);
  });

  it('deve retornar apenas CONCLUÍDAS e CANCELADAS quando type=history', () => {
    const result = filterReservations(mockReservations, 'history');

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('2');
    expect(result[1].id).toBe('3');
    expect(result.every((r) => r.status !== 'ACTIVE')).toBe(true);
  });

  it('deve retornar TODAS as reservas se o type não for especificado', () => {
    const result = filterReservations(mockReservations, null);

    expect(result).toHaveLength(4);
  });
});