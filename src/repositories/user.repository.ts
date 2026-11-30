import { randomUUID } from 'crypto';
import { hashPassword } from '@/lib/password';
import { createSupabaseAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { UpdateUserProfileInput } from '@/schemas/user.schema';
import type { AdminRoleAuditEntry, AdminUserRecord } from '@/types/admin';
import { CreateUserRecordInput, UserEntity, UserRole } from '@/types/user';

export class DuplicateEmailError extends Error {
  public readonly code = 'EMAIL_ALREADY_EXISTS' as const;

  constructor(email: string) {
    super(`O e-mail '${email}' já está cadastrado na plataforma.`);
    this.name = 'DuplicateEmailError';
  }
}

export interface IUserRepository {
  findByEmail(email: string): Promise<UserEntity | null>;
  findById(id: string): Promise<UserEntity | null>;
  findByIds(ids: string[]): Promise<UserEntity[]>;
  create(input: CreateUserRecordInput): Promise<UserEntity>;
  update(id: string, input: UpdateUserProfileInput): Promise<UserEntity | null>;
  clear?(): Promise<void>;
}

export type AdminRoleChangeOutcome =
  | { outcome: 'UPDATED'; user: AdminUserRecord; entry: AdminRoleAuditEntry }
  | {
      outcome:
        | 'NOT_FOUND'
        | 'CONFLICT'
        | 'PRIMARY_ADMIN_PROTECTED'
        | 'SELF_DEMOTION_FORBIDDEN'
        | 'INVALID_TRANSITION'
        | 'FORBIDDEN';
    };

/**
 * Repositório em memória com garantia de unicidade case-insensitive no e-mail (RN01).
 * Utilizado em ambiente de desenvolvimento local (quando Supabase não está configurado) e testes automatizados.
 */
export class InMemoryUserRepository implements IUserRepository {
  private usersById = new Map<string, UserEntity>();
  private userIdByEmail = new Map<string, string>();
  private roleAudit: AdminRoleAuditEntry[] = [];

  listForAdmin(offset: number, limit: number): AdminUserRecord[] {
    return Array.from(this.usersById.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(offset, offset + limit)
      .map(({ id, name, email, role, isActive }) => ({ id, name, email, role, isActive }));
  }

  getPrimaryAdminId(): string | null {
    const activeAdmins = Array.from(this.usersById.values()).filter(
      (user) => user.role === 'ADMIN' && user.isActive
    );
    if (activeAdmins.length === 0) return null;

    const explicitPrimary = activeAdmins.find((user) => user.isPrimaryAdmin);
    if (explicitPrimary) return explicitPrimary.id;

    const [oldestAdmin] = activeAdmins.sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
    );
    return oldestAdmin?.id ?? null;
  }

  listRoleAudit(offset: number, limit: number): AdminRoleAuditEntry[] {
    return this.roleAudit.slice(offset, offset + limit);
  }

  changeUserRole(input: {
    actorId: string;
    targetUserId: string;
    targetRole: UserRole;
    reason: string;
  }): AdminRoleChangeOutcome {
    const actor = this.usersById.get(input.actorId);
    if (!actor || !actor.isActive || actor.role !== 'ADMIN') {
      return { outcome: 'FORBIDDEN' };
    }

    const target = this.usersById.get(input.targetUserId);
    if (!target) {
      return { outcome: 'NOT_FOUND' };
    }

    if (target.role === input.targetRole) {
      return { outcome: 'CONFLICT' };
    }

    if (target.role !== 'ADMIN' && input.targetRole !== 'ADMIN') {
      return { outcome: 'INVALID_TRANSITION' };
    }

    if (target.role === 'ADMIN' && input.targetRole !== 'ADMIN') {
      if (target.id === this.getPrimaryAdminId() || target.isPrimaryAdmin) {
        return { outcome: 'PRIMARY_ADMIN_PROTECTED' };
      }
      if (target.id === actor.id) {
        return { outcome: 'SELF_DEMOTION_FORBIDDEN' };
      }
    }

    const now = new Date().toISOString();
    const updatedUser: UserEntity = {
      ...target,
      role: input.targetRole,
      updatedAt: now,
    };
    this.usersById.set(target.id, updatedUser);

    const entry: AdminRoleAuditEntry = {
      id: randomUUID(),
      actorId: actor.id,
      targetUserId: target.id,
      targetUserName: target.name,
      targetUserEmail: target.email,
      action: input.targetRole === 'ADMIN' ? 'PROMOTE_TO_ADMIN' : 'DEMOTE_FROM_ADMIN',
      previousRole: target.role,
      newRole: input.targetRole,
      reason: input.reason.trim(),
      createdAt: now,
    };
    this.roleAudit.unshift(entry);

    return {
      outcome: 'UPDATED',
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        isActive: updatedUser.isActive,
      },
      entry,
    };
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const userId = this.userIdByEmail.get(normalizedEmail);
    if (!userId) return null;
    return this.usersById.get(userId) ?? null;
  }

  async findById(id: string): Promise<UserEntity | null> {
    return this.usersById.get(id) ?? null;
  }

  async findByIds(ids: string[]): Promise<UserEntity[]> {
    const uniqueIds = Array.from(new Set(ids));
    return uniqueIds
      .map((id) => this.usersById.get(id))
      .filter((user): user is UserEntity => Boolean(user));
  }

  async create(input: CreateUserRecordInput): Promise<UserEntity> {
    const normalizedEmail = input.email.trim().toLowerCase();

    if (this.userIdByEmail.has(normalizedEmail)) {
      throw new DuplicateEmailError(normalizedEmail);
    }

    const now = new Date().toISOString();
    const user: UserEntity = {
      id: randomUUID(),
      authUserId: input.authUserId ?? null,
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash: input.passwordHash,
      role: input.role,
      phone: input.phone ?? null,
      isActive: true,
      isPrimaryAdmin: Boolean(input.isPrimaryAdmin && input.role === 'ADMIN'),
      createdAt: now,
      updatedAt: now,
    };

    this.usersById.set(user.id, user);
    this.userIdByEmail.set(normalizedEmail, user.id);

    return user;
  }

  async update(id: string, input: UpdateUserProfileInput): Promise<UserEntity | null> {
    const user = this.usersById.get(id);
    if (!user) return null;

    const updatedUser: UserEntity = {
      ...user,
      ...(input.name !== undefined && { name: input.name }),
      ...(input.phone !== undefined && { phone: input.phone }),
      updatedAt: new Date().toISOString(),
    };

    this.usersById.set(id, updatedUser);
    return updatedUser;
  }

  async clear(): Promise<void> {
    this.usersById.clear();
    this.userIdByEmail.clear();
    this.roleAudit = [];
  }
}

type SupabaseUserRow = {
  id: string;
  auth_user_id: string | null;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string | null;
  is_active: boolean;
  is_primary_admin?: boolean | null;
  created_at: string;
  updated_at: string;
};

function mapSupabaseUserRow(row: SupabaseUserRow): UserEntity {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    phone: row.phone,
    isActive: row.is_active,
    isPrimaryAdmin: Boolean(row.is_primary_admin),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Repositório oficial integrado ao PostgreSQL 15+ (Supabase) e Supabase Auth.
 * Garante RN01 (unicidade de ID e e-mail) tanto no Supabase Auth quanto na tabela public.users.
 */
export class SupabaseUserRepository implements IUserRepository {
  async findByEmail(email: string): Promise<UserEntity | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao consultar usuário por e-mail: ${error.message}`);
    }

    if (!data) return null;
    return mapSupabaseUserRow(data as SupabaseUserRow);
  }

  async findById(id: string): Promise<UserEntity | null> {
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao consultar usuário por ID: ${error.message}`);
    }

    if (!data) return null;
    return mapSupabaseUserRow(data as SupabaseUserRow);
  }

  async findByIds(ids: string[]): Promise<UserEntity[]> {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) return [];

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .in('id', uniqueIds);

    if (error) {
      throw new Error(`Erro ao consultar usuários por IDs: ${error.message}`);
    }

    return ((data ?? []) as SupabaseUserRow[]).map(mapSupabaseUserRow);
  }

  async create(input: CreateUserRecordInput): Promise<UserEntity> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from('users')
      .insert({
        auth_user_id: input.authUserId ?? null,
        name: input.name.trim(),
        email: normalizedEmail,
        password_hash: input.passwordHash,
        role: input.role,
        phone: input.phone ?? null,
        is_active: true,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505' || error.message.toLowerCase().includes('unique')) {
        throw new DuplicateEmailError(normalizedEmail);
      }
      throw new Error(`Erro ao persistir usuário no banco de dados: ${error.message}`);
    }

    return mapSupabaseUserRow(data as SupabaseUserRow);
  }

  async update(id: string, input: UpdateUserProfileInput): Promise<UserEntity | null> {
    const supabase = createSupabaseAdminClient();

    const updateData: Record<string, unknown> = {};
    if (input.name !== undefined) updateData.name = input.name;
    if (input.phone !== undefined) updateData.phone = input.phone;

    if (Object.keys(updateData).length === 0) {
      return this.findById(id);
    }

    updateData.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao atualizar usuário no banco de dados: ${error.message}`);
    }

    if (!data) return null;
    return mapSupabaseUserRow(data as SupabaseUserRow);
  }
}

const globalForUserRepository = globalThis as unknown as {
  inMemoryUserRepository?: InMemoryUserRepository;
  activeUserRepository?: IUserRepository;
};

function ensureDevInMemoryAdmin(repo: InMemoryUserRepository): void {
  if (process.env.NODE_ENV !== 'development' || isSupabaseConfigured()) return;
  const email = process.env.DEV_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.DEV_ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) return;

  const existing = repo.listForAdmin(0, 100).some((user) => user.email === email);
  if (existing) return;

  void repo.create({
    name: process.env.DEV_ADMIN_NAME?.trim() || 'Administrador Principal',
    email,
    passwordHash: hashPassword(password),
    role: 'ADMIN',
    isPrimaryAdmin: true,
  });
}

export function getInMemoryUserRepository(): InMemoryUserRepository {
  if (!globalForUserRepository.inMemoryUserRepository) {
    globalForUserRepository.inMemoryUserRepository = new InMemoryUserRepository();
  }
  ensureDevInMemoryAdmin(globalForUserRepository.inMemoryUserRepository);
  return globalForUserRepository.inMemoryUserRepository;
}

export function getUserRepository(): IUserRepository {
  if (globalForUserRepository.activeUserRepository) {
    return globalForUserRepository.activeUserRepository;
  }

  if (isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return new SupabaseUserRepository();
  }

  return getInMemoryUserRepository();
}

export function setUserRepository(repository: IUserRepository | undefined): void {
  globalForUserRepository.activeUserRepository = repository;
}
