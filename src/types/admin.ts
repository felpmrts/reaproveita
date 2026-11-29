import type { EstablishmentEntity, EstablishmentStatus } from '@/types/establishment';
import type { PublicUser } from '@/types/user';
import type { FoodBatch } from '@/repositories/food-batch.repository';

export const ADMIN_RESOURCES = ['users', 'establishments', 'offers', 'audit'] as const;
export type AdminResource = (typeof ADMIN_RESOURCES)[number];
export const ADMIN_ACTIONS = ['APPROVE_ESTABLISHMENT', 'SUSPEND_ESTABLISHMENT'] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export interface AdminAuditEntry {
  id: string;
  actorId: string;
  establishmentId: string;
  establishmentName: string;
  action: AdminAction;
  previousStatus: EstablishmentStatus;
  newStatus: EstablishmentStatus;
  reason: string;
  createdAt: string;
}

export interface AdminRecords {
  users: Pick<PublicUser, 'id' | 'name' | 'email' | 'role' | 'isActive'>;
  establishments: Pick<EstablishmentEntity, 'id' | 'name' | 'cnpj' | 'city' | 'state' | 'status'>;
  offers: Pick<FoodBatch, 'id' | 'name' | 'establishmentId' | 'status' | 'publishedAt'> & {
    establishmentName: string | null;
  };
  audit: AdminAuditEntry;
}

export const ADMIN_PAGE_SIZE = 25;
export type AdminPage<T> = { items: T[]; hasNext: boolean };

export function adminPage<T>(rows: T[]): AdminPage<T> {
  return { items: rows.slice(0, ADMIN_PAGE_SIZE), hasNext: rows.length > ADMIN_PAGE_SIZE };
}
