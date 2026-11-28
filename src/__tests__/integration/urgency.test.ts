import { describe, it, expect } from 'vitest';
import { calculateFoodBatchUrgency } from '@/services/food-batch.service';

describe('Testes de Urgência (ST14)', () => {
  // Data base para os testes: 1 de Janeiro de 2026, 12:00
  const now = new Date('2026-01-01T12:00:00Z');

  it('deve classificar como CRITICAL se faltar menos de 2 horas', () => {
    const batch = {
      expiresAt: '2026-01-01T13:00:00Z', // 1 hora depois
      pickupEndsAt: '2026-01-01T14:00:00Z',
      status: 'ACTIVE' as const
    };
    const result = calculateFoodBatchUrgency(batch, now);
    expect(result.level).toBe('CRITICAL');
  });

  it('deve classificar como HIGH se faltar entre 2 e 6 horas', () => {
    const batch = {
      expiresAt: '2026-01-01T16:00:00Z', // 4 horas depois
      pickupEndsAt: '2026-01-01T17:00:00Z',
      status: 'ACTIVE' as const
    };
    const result = calculateFoodBatchUrgency(batch, now);
    expect(result.level).toBe('HIGH');
  });

  it('deve classificar como MEDIUM se faltar entre 6 e 24 horas', () => {
    const batch = {
      expiresAt: '2026-01-02T10:00:00Z', // 22 horas depois
      pickupEndsAt: '2026-01-02T11:00:00Z',
      status: 'ACTIVE' as const
    };
    const result = calculateFoodBatchUrgency(batch, now);
    expect(result.level).toBe('MEDIUM');
  });

  it('deve classificar como EXPIRED se a data já passou', () => {
    const batch = {
      expiresAt: '2026-01-01T10:00:00Z', // 2 horas atrás
      pickupEndsAt: '2026-01-01T11:00:00Z',
      status: 'ACTIVE' as const
    };
    const result = calculateFoodBatchUrgency(batch, now);
    expect(result.level).toBe('EXPIRED');
  });
});