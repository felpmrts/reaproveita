import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { getInMemoryEstablishmentRepository } from '@/repositories/establishment.repository';
import { listLocalOffersForAdmin } from '@/repositories/food-batch.repository';
import { getInMemoryUserRepository } from '@/repositories/user.repository';
import { adminPage, ADMIN_PAGE_SIZE, type AdminAuditEntry, type AdminRecords, type AdminResource } from '@/types/admin';

const sources = {
  users: { table: 'users', order: 'created_at', columns: 'id,name,email,role,isActive:is_active' },
  establishments: { table: 'establishments', order: 'created_at', columns: 'id,name,cnpj,city,state,status' },
  offers: {
    table: 'food_batches', order: 'published_at',
    columns: 'id,name,establishmentId:establishment_id,status,publishedAt:published_at,establishment:establishments(name)',
  },
  audit: {
    table: 'admin_moderation_audit', order: 'created_at',
    columns: 'id,actorId:actor_id,establishmentId:establishment_id,establishmentName:establishment_name,action,previousStatus:previous_status,newStatus:new_status,reason,createdAt:created_at',
  },
} as const;

type OfferRow = Omit<AdminRecords['offers'], 'establishmentName'> & { establishment: { name: string } | null };

export async function listAdminRecords(resource: AdminResource, page: number) {
  const offset = (page - 1) * ADMIN_PAGE_SIZE;
  if (!isSupabaseConfigured()) {
    const limit = ADMIN_PAGE_SIZE + 1;
    const establishments = getInMemoryEstablishmentRepository();
    switch (resource) {
      case 'users':
        return adminPage(getInMemoryUserRepository().listForAdmin(offset, limit));
      case 'establishments':
        return adminPage(establishments.listForAdmin(offset, limit));
      case 'audit':
        return adminPage(establishments.listAdminAudit(offset, limit));
      case 'offers': {
        const offers = listLocalOffersForAdmin(offset, limit);
        const linked = await establishments.findByIds(offers.map((offer) => offer.establishmentId));
        const names = new Map(linked.map(({ id, name }) => [id, name]));
        return adminPage(offers.map((offer) => ({
          ...offer, establishmentName: names.get(offer.establishmentId) ?? null,
        })));
      }
    }
  }

  const { table, order, columns } = sources[resource];
  const { data, error } = await createSupabaseAdminClient().from(table).select(columns)
    .order(order, { ascending: false }).order('id', { ascending: false })
    .range(offset, offset + ADMIN_PAGE_SIZE);
  if (error) throw new Error(error.message);
  if (resource === 'offers') {
    return adminPage((data as unknown as OfferRow[]).map(({ establishment, ...offer }) => ({
      ...offer, establishmentName: establishment?.name ?? null,
    })));
  }
  return adminPage(data as unknown as AdminRecords[AdminResource][]);
}

type ModerationInput = Pick<AdminAuditEntry, 'actorId' | 'establishmentId' | 'action' | 'reason' | 'previousStatus'>;
type ModerationResult = { outcome: 'UPDATED'; entry: AdminAuditEntry }
  | { outcome: 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' };

export async function moderateEstablishment(input: ModerationInput): Promise<ModerationResult> {
  if (!isSupabaseConfigured()) return getInMemoryEstablishmentRepository().moderate(input);

  const { data, error } = await createSupabaseAdminClient().rpc('moderate_establishment', {
    p_actor_id: input.actorId, p_establishment_id: input.establishmentId,
    p_action: input.action, p_reason: input.reason, p_previous_status: input.previousStatus,
  });
  if (error || !data) throw new Error(error?.message ?? 'Falha na moderação.');
  return data as ModerationResult;
}
