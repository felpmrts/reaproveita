import { randomUUID } from 'crypto';
import { CreateEstablishmentInput, UpdateEstablishmentInput } from '@/schemas/establishment.schema';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { EstablishmentEntity, EstablishmentStatus } from '@/types/establishment';
import type { AdminAction, AdminAuditEntry, AdminEstablishmentRecord } from '@/types/admin';

export class DuplicateCnpjError extends Error {
  public readonly code = 'CNPJ_ALREADY_EXISTS' as const;

  constructor() {
    super('Já existe um estabelecimento cadastrado com este CNPJ.');
    this.name = 'DuplicateCnpjError';
  }
}

export interface IEstablishmentRepository {
  create(ownerId: string, input: CreateEstablishmentInput): Promise<EstablishmentEntity>;
  findById(id: string): Promise<EstablishmentEntity | null>;
  findByIds(ids: string[]): Promise<EstablishmentEntity[]>;
  findByCnpj(cnpj: string): Promise<EstablishmentEntity | null>;
  findByOwner(ownerId: string): Promise<EstablishmentEntity[]>;
  updateStatus(id: string, status: EstablishmentStatus): Promise<EstablishmentEntity | null>;
  updateOwned(id: string, ownerId: string, patch: UpdateEstablishmentInput): Promise<EstablishmentEntity | null>;
  clear?(): Promise<void>;
}

const MODERATION_TARGET_STATUS: Record<AdminAction, EstablishmentStatus> = {
  APPROVE_ESTABLISHMENT: 'APPROVED',
  REJECT_ESTABLISHMENT: 'REJECTED',
  SUSPEND_ESTABLISHMENT: 'SUSPENDED',
};

function toAdminEstablishmentRecord(est: EstablishmentEntity): AdminEstablishmentRecord {
  return {
    id: est.id,
    name: est.name,
    cnpj: est.cnpj,
    email: est.email,
    phone: est.phone,
    zipCode: est.zipCode,
    street: est.street,
    number: est.number,
    complement: est.complement ?? null,
    neighborhood: est.neighborhood,
    city: est.city,
    state: est.state,
    latitude: est.latitude ?? null,
    longitude: est.longitude ?? null,
    status: est.status,
    reviewNotes: est.reviewNotes ?? null,
    reviewedAt: est.reviewedAt ?? null,
    createdAt: est.createdAt,
  };
}

export class InMemoryEstablishmentRepository implements IEstablishmentRepository {
  private establishments = new Map<string, EstablishmentEntity>();
  private establishmentIdByCnpj = new Map<string, string>();
  private adminAudit: AdminAuditEntry[] = [];

  listForAdmin(offset: number, limit: number, status?: EstablishmentStatus): AdminEstablishmentRecord[] {
    return Array.from(this.establishments.values())
      .filter((item) => !status || item.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(offset, offset + limit)
      .map(toAdminEstablishmentRecord);
  }

  countPending(): number {
    let pending = 0;
    for (const item of Array.from(this.establishments.values())) {
      if (item.status === 'PENDING') pending += 1;
    }
    return pending;
  }

  listAdminAudit(offset: number, limit: number): AdminAuditEntry[] {
    return this.adminAudit.slice(offset, offset + limit);
  }

  isSuspended(id: string): boolean {
    return this.establishments.get(id)?.status === 'SUSPENDED';
  }

  moderate(input: Pick<AdminAuditEntry, 'actorId' | 'establishmentId' | 'action' | 'reason' | 'previousStatus'>) {
    const current = this.establishments.get(input.establishmentId);
    if (!current) return { outcome: 'NOT_FOUND' as const };
    const newStatus = MODERATION_TARGET_STATUS[input.action];
    if (current.status !== input.previousStatus || current.status === newStatus) {
      return { outcome: 'CONFLICT' as const };
    }

    const trimmedReason = input.reason.trim();
    const now = new Date().toISOString();
    const entry = {
      ...input,
      reason: trimmedReason,
      id: randomUUID(),
      establishmentName: current.name,
      newStatus,
      createdAt: now,
    } satisfies AdminAuditEntry;

    this.establishments.set(current.id, {
      ...current,
      status: newStatus,
      reviewNotes: newStatus === 'APPROVED' ? null : trimmedReason,
      reviewedAt: now,
      updatedAt: now,
    });
    this.adminAudit.unshift(entry);
    return { outcome: 'UPDATED' as const, entry };
  }

  async create(ownerId: string, input: CreateEstablishmentInput): Promise<EstablishmentEntity> {
    if (this.establishmentIdByCnpj.has(input.cnpj)) throw new DuplicateCnpjError();

    const now = new Date().toISOString();
    const establishment: EstablishmentEntity = {
      id: randomUUID(),
      ownerId,
      ...input,
      complement: input.complement ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      status: process.env.NODE_ENV === 'development'
        && process.env.DEV_APPROVE_LOCAL_ESTABLISHMENTS === 'true'
        && !isSupabaseConfigured()
        ? 'APPROVED'
        : 'PENDING',
      reviewNotes: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.establishments.set(establishment.id, establishment);
    this.establishmentIdByCnpj.set(establishment.cnpj, establishment.id);
    return establishment;
  }

  async findByCnpj(cnpj: string): Promise<EstablishmentEntity | null> {
    const id = this.establishmentIdByCnpj.get(cnpj);
    return id ? this.establishments.get(id) ?? null : null;
  }

  async findById(id: string): Promise<EstablishmentEntity | null> {
    return this.establishments.get(id) ?? null;
  }

  async findByIds(ids: string[]): Promise<EstablishmentEntity[]> {
    const uniqueIds = Array.from(new Set(ids));
    return uniqueIds
      .map((id) => this.establishments.get(id))
      .filter((establishment): establishment is EstablishmentEntity => Boolean(establishment));
  }

  async findByOwner(ownerId: string): Promise<EstablishmentEntity[]> {
    return Array.from(this.establishments.values()).filter((item) => item.ownerId === ownerId);
  }

  async updateStatus(id: string, status: EstablishmentStatus): Promise<EstablishmentEntity | null> {
    const current = this.establishments.get(id);
    if (!current) return null;
    const updated = { ...current, status, updatedAt: new Date().toISOString() };
    this.establishments.set(id, updated);
    return updated;
  }

  async updateOwned(id: string, ownerId: string, patch: UpdateEstablishmentInput): Promise<EstablishmentEntity | null> {
    const current = this.establishments.get(id);
    if (!current || current.ownerId !== ownerId) return null;

    const { resubmitForReview, ...fields } = patch;
    const shouldResubmit = resubmitForReview === true && current.status === 'REJECTED';
    const updated: EstablishmentEntity = {
      ...current,
      ...fields,
      ...(shouldResubmit ? { status: 'PENDING', reviewNotes: null, reviewedAt: null } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.establishments.set(id, updated);
    return updated;
  }

  async clear(): Promise<void> {
    this.establishments.clear();
    this.establishmentIdByCnpj.clear();
    this.adminAudit = [];
  }
}

type EstablishmentRow = {
  id: string;
  owner_id: string;
  name: string;
  cnpj: string;
  email: string;
  phone: string;
  zip_code: string;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  status: EstablishmentEntity['status'];
  review_notes?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
};

function fromRow(row: EstablishmentRow): EstablishmentEntity {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    cnpj: row.cnpj,
    email: row.email,
    phone: row.phone,
    zipCode: row.zip_code,
    street: row.street,
    number: row.number,
    complement: row.complement,
    neighborhood: row.neighborhood,
    city: row.city,
    state: row.state,
    latitude: row.latitude,
    longitude: row.longitude,
    status: row.status,
    reviewNotes: row.review_notes ?? null,
    reviewedAt: row.reviewed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isMissingEstablishmentsTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST205' || error.code === '42P01') return true;
  const message = error.message?.toLowerCase() ?? '';
  return (
    message.includes('public.establishments') &&
    (message.includes('schema cache') || message.includes('does not exist'))
  );
}

export class SupabaseEstablishmentRepository implements IEstablishmentRepository {
  async updateOwned(id: string, ownerId: string, patch: UpdateEstablishmentInput): Promise<EstablishmentEntity | null> {
    const { zipCode, resubmitForReview, ...fields } = patch;
    const supabase = createSupabaseAdminClient();
    let shouldResubmit = false;

    if (resubmitForReview === true) {
      const current = await this.findById(id);
      if (!current || current.ownerId !== ownerId) return null;
      shouldResubmit = current.status === 'REJECTED';
    }

    const updatePayload: Record<string, unknown> = {
      ...fields,
      ...(zipCode !== undefined ? { zip_code: zipCode } : {}),
      ...(shouldResubmit ? { status: 'PENDING', review_notes: null, reviewed_at: null } : {}),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('establishments')
      .update(updatePayload)
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('*')
      .maybeSingle();

    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().updateOwned(id, ownerId, patch);
    }
    if (error) throw new Error(error.message);
    return data ? fromRow(data as EstablishmentRow) : null;
  }

  async create(ownerId: string, input: CreateEstablishmentInput): Promise<EstablishmentEntity> {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from('establishments')
      .insert({
        owner_id: ownerId,
        name: input.name,
        cnpj: input.cnpj,
        email: input.email,
        phone: input.phone,
        zip_code: input.zipCode,
        street: input.street,
        number: input.number,
        complement: input.complement ?? null,
        neighborhood: input.neighborhood,
        city: input.city,
        state: input.state,
        latitude: input.latitude,
        longitude: input.longitude,
      })
      .select('*')
      .single();

    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().create(ownerId, input);
    }
    if (error?.code === '23505') throw new DuplicateCnpjError();
    if (error || !data) throw new Error(error?.message ?? 'Não foi possível cadastrar o estabelecimento.');
    return fromRow(data as EstablishmentRow);
  }

  async findByCnpj(cnpj: string): Promise<EstablishmentEntity | null> {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from('establishments').select('*').eq('cnpj', cnpj).maybeSingle();
    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().findByCnpj(cnpj);
    }
    if (error) throw new Error(error.message);
    return data ? fromRow(data as EstablishmentRow) : null;
  }

  async findById(id: string): Promise<EstablishmentEntity | null> {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from('establishments').select('*').eq('id', id).maybeSingle();
    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().findById(id);
    }
    if (error) throw new Error(error.message);
    return data ? fromRow(data as EstablishmentRow) : null;
  }

  async findByIds(ids: string[]): Promise<EstablishmentEntity[]> {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) return [];

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from('establishments').select('*').in('id', uniqueIds);
    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().findByIds(uniqueIds);
    }
    if (error) throw new Error(error.message);
    return (data as EstablishmentRow[] | null)?.map(fromRow) ?? [];
  }

  async findByOwner(ownerId: string): Promise<EstablishmentEntity[]> {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from('establishments')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });
    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().findByOwner(ownerId);
    }
    if (error) throw new Error(error.message);
    return (data as EstablishmentRow[] | null)?.map(fromRow) ?? [];
  }

  async updateStatus(id: string, status: EstablishmentStatus): Promise<EstablishmentEntity | null> {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from('establishments')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (isMissingEstablishmentsTableError(error)) {
      return getInMemoryEstablishmentRepository().updateStatus(id, status);
    }
    if (error) throw new Error(error.message);
    return data ? fromRow(data as EstablishmentRow) : null;
  }
}

const globalRepository = globalThis as unknown as {
  inMemoryEstablishmentRepository?: InMemoryEstablishmentRepository;
};

export function getInMemoryEstablishmentRepository(): InMemoryEstablishmentRepository {
  if (!globalRepository.inMemoryEstablishmentRepository) {
    globalRepository.inMemoryEstablishmentRepository = new InMemoryEstablishmentRepository();
  }
  return globalRepository.inMemoryEstablishmentRepository;
}

export function getEstablishmentRepository(): IEstablishmentRepository {
  if (isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return new SupabaseEstablishmentRepository();
  }
  return getInMemoryEstablishmentRepository();
}
