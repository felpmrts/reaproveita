import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { getInMemoryEstablishmentRepository } from '@/repositories/establishment.repository';
import { listLocalOffersForAdmin } from '@/repositories/food-batch.repository';
import { getInMemoryUserRepository, type AdminRoleChangeOutcome } from '@/repositories/user.repository';
import {
  adminPage,
  ADMIN_PAGE_SIZE,
  type AdminAuditEntry,
  type AdminAuditRecord,
  type AdminRecords,
  type AdminResource,
  type AdminRoleAuditEntry,
} from '@/types/admin';
import type { EstablishmentStatus } from '@/types/establishment';
import type { UserRole } from '@/types/user';

const sources = {
  users: { table: 'users', order: 'created_at', columns: 'id,name,email,role,isActive:is_active' },
  establishments: {
    table: 'establishments',
    order: 'created_at',
    columns:
      'id,name,cnpj,email,phone,zipCode:zip_code,street,number,complement,neighborhood,city,state,latitude,longitude,status,reviewNotes:review_notes,reviewedAt:reviewed_at,createdAt:created_at',
    fallbackColumns: 'id,name,cnpj,email,phone,zipCode:zip_code,street,number,complement,neighborhood,city,state,latitude,longitude,status,createdAt:created_at',
  },
  offers: {
    table: 'food_batches',
    order: 'published_at',
    columns: 'id,name,establishmentId:establishment_id,status,publishedAt:published_at,establishment:establishments(name)',
  },
  audit: {
    table: 'admin_moderation_audit',
    order: 'created_at',
    columns:
      'id,actorId:actor_id,establishmentId:establishment_id,establishmentName:establishment_name,action,previousStatus:previous_status,newStatus:new_status,reason,createdAt:created_at',
  },
  roleAudit: {
    table: 'admin_role_audit',
    order: 'created_at',
    columns:
      'id,actorId:actor_id,targetUserId:target_user_id,targetUserName:target_user_name,targetUserEmail:target_user_email,action,previousRole:previous_role,newRole:new_role,reason,createdAt:created_at',
  },
} as const;

type OfferRow = Omit<AdminRecords['offers'], 'establishmentName'> & { establishment: { name: string } | null };

function isMissingSchemaError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01' || error.code === '42703') return true;
  const message = error.message?.toLowerCase() ?? '';
  return message.includes('does not exist') || message.includes('schema cache') || message.includes('column');
}

function mergeAuditEntries(entries: AdminAuditRecord[], offset: number, limit: number): AdminAuditRecord[] {
  return entries
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    .slice(offset, offset + limit);
}

async function resolveSupabasePrimaryAdminId(): Promise<string | null> {
  const supabase = createSupabaseAdminClient();
  const explicit = await supabase
    .from('users')
    .select('id')
    .eq('is_primary_admin', true)
    .limit(1)
    .maybeSingle();

  if (!explicit.error && explicit.data?.id) {
    return explicit.data.id as string;
  }

  const fallback = await supabase
    .from('users')
    .select('id')
    .eq('role', 'ADMIN')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (fallback.error) throw new Error(fallback.error.message);
  return (fallback.data?.id as string | undefined) ?? null;
}

export async function listAdminRecords(
  resource: AdminResource,
  page: number,
  options?: { status?: EstablishmentStatus; currentAdminId?: string }
) {
  const offset = (page - 1) * ADMIN_PAGE_SIZE;
  if (!isSupabaseConfigured()) {
    const limit = ADMIN_PAGE_SIZE + 1;
    const establishments = getInMemoryEstablishmentRepository();
    const users = getInMemoryUserRepository();

    switch (resource) {
      case 'users':
        return adminPage(users.listForAdmin(offset, limit), {
          primaryAdminId: users.getPrimaryAdminId(),
          ...(options?.currentAdminId ? { currentAdminId: options.currentAdminId } : {}),
        });
      case 'establishments':
        return adminPage(establishments.listForAdmin(offset, limit, options?.status), {
          pendingCount: establishments.countPending(),
        });
      case 'audit': {
        const windowSize = offset + limit;
        const merged = mergeAuditEntries(
          [...establishments.listAdminAudit(0, windowSize), ...users.listRoleAudit(0, windowSize)],
          offset,
          limit
        );
        return adminPage(merged);
      }
      case 'offers': {
        const offers = listLocalOffersForAdmin(offset, limit);
        const linked = await establishments.findByIds(offers.map((offer) => offer.establishmentId));
        const names = new Map(linked.map(({ id, name }) => [id, name]));
        return adminPage(
          offers.map((offer) => ({
            ...offer,
            establishmentName: names.get(offer.establishmentId) ?? null,
          }))
        );
      }
    }
  }

  const supabase = createSupabaseAdminClient();

  if (resource === 'users') {
    const { table, order, columns } = sources.users;
    const [{ data, error }, primaryAdminId] = await Promise.all([
      supabase
        .from(table)
        .select(columns)
        .order(order, { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + ADMIN_PAGE_SIZE),
      resolveSupabasePrimaryAdminId(),
    ]);
    if (error) throw new Error(error.message);
    return adminPage(data as unknown as AdminRecords['users'][], {
      primaryAdminId,
      ...(options?.currentAdminId ? { currentAdminId: options.currentAdminId } : {}),
    });
  }

  if (resource === 'establishments') {
    const { table, order, columns, fallbackColumns } = sources.establishments;
    const buildQuery = (selectColumns: string) => {
      let query = supabase.from(table).select(selectColumns);
      if (options?.status) query = query.eq('status', options.status);
      return query
        .order(order, { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + ADMIN_PAGE_SIZE);
    };

    const [listResult, pendingResult] = await Promise.all([
      buildQuery(columns),
      supabase.from(table).select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
    ]);

    let rows = listResult.data;
    if (listResult.error) {
      if (!isMissingSchemaError(listResult.error)) throw new Error(listResult.error.message);
      const fallback = await buildQuery(fallbackColumns);
      if (fallback.error) throw new Error(fallback.error.message);
      rows = fallback.data;
    }

    if (pendingResult.error) throw new Error(pendingResult.error.message);
    return adminPage((rows ?? []) as unknown as AdminRecords['establishments'][], {
      pendingCount: pendingResult.count ?? 0,
    });
  }

  if (resource === 'audit') {
    const windowEnd = offset + ADMIN_PAGE_SIZE;
    const [moderationResult, roleResult] = await Promise.all([
      supabase
        .from(sources.audit.table)
        .select(sources.audit.columns)
        .order(sources.audit.order, { ascending: false })
        .order('id', { ascending: false })
        .range(0, windowEnd),
      supabase
        .from(sources.roleAudit.table)
        .select(sources.roleAudit.columns)
        .order(sources.roleAudit.order, { ascending: false })
        .order('id', { ascending: false })
        .range(0, windowEnd),
    ]);

    if (moderationResult.error) throw new Error(moderationResult.error.message);
    if (roleResult.error && !isMissingSchemaError(roleResult.error)) {
      throw new Error(roleResult.error.message);
    }

    const moderationItems = (moderationResult.data ?? []) as unknown as AdminAuditEntry[];
    const roleItems = roleResult.error
      ? []
      : ((roleResult.data ?? []) as unknown as AdminRoleAuditEntry[]);

    const merged = mergeAuditEntries(
      [...moderationItems, ...roleItems],
      offset,
      ADMIN_PAGE_SIZE + 1
    );
    return adminPage(merged);
  }

  const { table, order, columns } = sources.offers;
  const { data, error } = await supabase
    .from(table)
    .select(columns)
    .order(order, { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + ADMIN_PAGE_SIZE);
  if (error) throw new Error(error.message);
  return adminPage(
    (data as unknown as OfferRow[]).map(({ establishment, ...offer }) => ({
      ...offer,
      establishmentName: establishment?.name ?? null,
    }))
  );
}

type ModerationInput = Pick<AdminAuditEntry, 'actorId' | 'establishmentId' | 'action' | 'reason' | 'previousStatus'>;
type ModerationResult =
  | { outcome: 'UPDATED'; entry: AdminAuditEntry }
  | { outcome: 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' };

export async function moderateEstablishment(input: ModerationInput): Promise<ModerationResult> {
  if (!isSupabaseConfigured()) return getInMemoryEstablishmentRepository().moderate(input);

  const { data, error } = await createSupabaseAdminClient().rpc('moderate_establishment', {
    p_actor_id: input.actorId,
    p_establishment_id: input.establishmentId,
    p_action: input.action,
    p_reason: input.reason,
    p_previous_status: input.previousStatus,
  });
  if (error || !data) throw new Error(error?.message ?? 'Falha na moderação.');
  return data as ModerationResult;
}

export async function updateUserRoleByAdmin(input: {
  actorId: string;
  targetUserId: string;
  targetRole: UserRole;
  reason: string;
}): Promise<AdminRoleChangeOutcome> {
  if (!isSupabaseConfigured()) {
    return getInMemoryUserRepository().changeUserRole(input);
  }

  const { data, error } = await createSupabaseAdminClient().rpc('manage_admin_user_role', {
    p_actor_id: input.actorId,
    p_target_user_id: input.targetUserId,
    p_target_role: input.targetRole,
    p_reason: input.reason,
  });

  if (error || !data) {
    throw new Error(error?.message ?? 'Falha ao atualizar perfil do usuário.');
  }

  const payload = data as { outcome?: string; user?: unknown; entry?: unknown };
  if (payload.outcome === 'INVALID_INPUT') {
    return { outcome: 'INVALID_TRANSITION' };
  }
  return data as AdminRoleChangeOutcome;
}
