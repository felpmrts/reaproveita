import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class DummyServerWebSocket {};
}

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function parseArgs(argv) {
  const options = {
    forcePrimary: false,
  };
  for (const arg of argv) {
    if (arg === '--force-primary') {
      options.forcePrimary = true;
    } else if (arg.startsWith('--email=')) {
      options.email = arg.slice('--email='.length);
    } else if (arg.startsWith('--password=')) {
      options.password = arg.slice('--password='.length);
    } else if (arg.startsWith('--name=')) {
      options.name = arg.slice('--name='.length);
    }
  }
  return options;
}

function hashPassword(plainPassword) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

async function ensureAuthUser(supabase, { email, password, name }) {
  try {
    const created = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, role: 'ADMIN' },
    });
    if (!created.error && created.data?.user?.id) {
      return created.data.user.id;
    }

    let page = 1;
    while (page <= 10) {
      const listed = await supabase.auth.admin.listUsers({ page, perPage: 200 });
      if (listed.error || !listed.data?.users?.length) break;
      const found = listed.data.users.find((item) => item.email?.toLowerCase() === email);
      if (found) {
        await supabase.auth.admin.updateUserById(found.id, {
          password,
          email_confirm: true,
          user_metadata: { ...(found.user_metadata ?? {}), name, role: 'ADMIN' },
        });
        return found.id;
      }
      if (listed.data.users.length < 200) break;
      page += 1;
    }
  } catch (error) {
    console.warn('Aviso: não foi possível sincronizar no Supabase Auth:', error instanceof Error ? error.message : error);
  }
  return null;
}

async function main() {
  const root = process.cwd();
  loadEnvFile(resolve(root, '.env.local'));
  loadEnvFile(resolve(root, '.env'));

  const args = parseArgs(process.argv.slice(2));
  const email = (args.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = args.password || process.env.ADMIN_PASSWORD || '';
  const name = (args.name || process.env.ADMIN_NAME || 'Administrador Principal').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Erro: informe um e-mail válido via --email=... ou ADMIN_EMAIL.');
    process.exit(1);
  }
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    console.error('Erro: a senha deve ter no mínimo 8 caracteres com letras e números (--password=... ou ADMIN_PASSWORD).');
    process.exit(1);
  }
  if (name.length < 3) {
    console.error('Erro: o nome do administrador deve ter ao menos 3 caracteres.');
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Erro: configure NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em .env.local.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const authUserId = await ensureAuthUser(supabase, { email, password, name });
  const passwordHash = hashPassword(password);

  const primaryCheck = await supabase
    .from('users')
    .select('id, email')
    .eq('is_primary_admin', true)
    .maybeSingle();

  const hasPrimaryColumn = !primaryCheck.error || !primaryCheck.error.message.toLowerCase().includes('is_primary_admin');
  if (!hasPrimaryColumn) {
    console.error('Erro: a coluna public.users.is_primary_admin ainda não existe. Aplique a migration 20261130000001_admin_establishment_review_workflow.sql primeiro.');
    process.exit(1);
  }
  if (primaryCheck.error) {
    console.error('Erro ao verificar administrador principal:', primaryCheck.error.message);
    process.exit(1);
  }

  const existingUser = await supabase
    .from('users')
    .select('id, email, is_primary_admin')
    .ilike('email', email)
    .maybeSingle();

  if (existingUser.error) {
    console.error('Erro ao consultar public.users:', existingUser.error.message);
    process.exit(1);
  }

  const shouldBePrimary =
    args.forcePrimary ||
    !primaryCheck.data ||
    (existingUser.data && primaryCheck.data.id === existingUser.data.id);

  if (args.forcePrimary && primaryCheck.data && primaryCheck.data.id !== existingUser.data?.id) {
    const clearPrimary = await supabase
      .from('users')
      .update({ is_primary_admin: false })
      .eq('id', primaryCheck.data.id);
    if (clearPrimary.error) {
      console.error('Erro ao transferir administrador principal:', clearPrimary.error.message);
      process.exit(1);
    }
  }

  if (existingUser.data) {
    const updated = await supabase
      .from('users')
      .update({
        name,
        role: 'ADMIN',
        is_active: true,
        password_hash: passwordHash,
        ...(authUserId ? { auth_user_id: authUserId } : {}),
        ...(shouldBePrimary ? { is_primary_admin: true } : {}),
      })
      .eq('id', existingUser.data.id)
      .select('id, email, role, is_primary_admin')
      .single();

    if (updated.error) {
      console.error('Erro ao atualizar administrador:', updated.error.message);
      process.exit(1);
    }

    console.log(
      `Administrador atualizado com sucesso: ${updated.data.email} (id: ${updated.data.id}, principal: ${updated.data.is_primary_admin ? 'sim' : 'não'}).`
    );
    return;
  }

  const inserted = await supabase
    .from('users')
    .insert({
      auth_user_id: authUserId,
      name,
      email,
      password_hash: passwordHash,
      role: 'ADMIN',
      is_active: true,
      is_primary_admin: shouldBePrimary,
    })
    .select('id, email, role, is_primary_admin')
    .single();

  if (inserted.error) {
    console.error('Erro ao criar administrador:', inserted.error.message);
    process.exit(1);
  }

  console.log(
    `Administrador criado com sucesso: ${inserted.data.email} (id: ${inserted.data.id}, principal: ${inserted.data.is_primary_admin ? 'sim' : 'não'}).`
  );
}

main().catch((error) => {
  console.error('Falha inesperada no seed de administrador:', error);
  process.exit(1);
});
