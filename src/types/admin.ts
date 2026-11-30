import type { EstablishmentEntity, EstablishmentStatus } from '@/types/establishment';
import type { PublicUser, UserRole } from '@/types/user';
import type { FoodBatch } from '@/repositories/food-batch.repository';

export const ADMIN_RESOURCES = ['users', 'establishments', 'offers', 'audit'] as const;
export type AdminResource = (typeof ADMIN_RESOURCES)[number];

export const ADMIN_ACTIONS = [
  'APPROVE_ESTABLISHMENT',
  'REJECT_ESTABLISHMENT',
  'SUSPEND_ESTABLISHMENT',
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const ADMIN_USER_ROLE_ACTIONS = ['PROMOTE_TO_ADMIN', 'DEMOTE_FROM_ADMIN'] as const;
export type AdminUserRoleAction = (typeof ADMIN_USER_ROLE_ACTIONS)[number];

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

export interface AdminRoleAuditEntry {
  id: string;
  actorId: string;
  targetUserId: string;
  targetUserName: string;
  targetUserEmail: string;
  action: AdminUserRoleAction;
  previousRole: UserRole;
  newRole: UserRole;
  reason: string;
  createdAt: string;
}

export type AdminAuditRecord = AdminAuditEntry | AdminRoleAuditEntry;

export type AdminUserRecord = Pick<PublicUser, 'id' | 'name' | 'email' | 'role' | 'isActive'>;

export type AdminEstablishmentRecord = Pick<
  EstablishmentEntity,
  'id' | 'name' | 'cnpj' | 'city' | 'state' | 'status'
> &
  Partial<
    Pick<
      EstablishmentEntity,
      | 'email'
      | 'phone'
      | 'zipCode'
      | 'street'
      | 'number'
      | 'complement'
      | 'neighborhood'
      | 'latitude'
      | 'longitude'
      | 'reviewNotes'
      | 'reviewedAt'
      | 'createdAt'
    >
  >;

export interface AdminRecords {
  users: AdminUserRecord;
  establishments: AdminEstablishmentRecord;
  offers: Pick<FoodBatch, 'id' | 'name' | 'establishmentId' | 'status' | 'publishedAt'> & {
    establishmentName: string | null;
  };
  audit: AdminAuditRecord;
}

export const ADMIN_PAGE_SIZE = 25;
export type AdminPage<T> = {
  items: T[];
  hasNext: boolean;
  pendingCount?: number;
  primaryAdminId?: string | null;
  currentAdminId?: string;
};

export function adminPage<T>(
  rows: T[],
  metadata?: Omit<AdminPage<T>, 'items' | 'hasNext'>
): AdminPage<T> {
  return {
    items: rows.slice(0, ADMIN_PAGE_SIZE),
    hasNext: rows.length > ADMIN_PAGE_SIZE,
    ...metadata,
  };
}
