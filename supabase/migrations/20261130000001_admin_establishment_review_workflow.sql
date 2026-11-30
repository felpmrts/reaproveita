-- Fluxo administrativo completo de revisão de estabelecimentos (aprovar, rejeitar, suspender),
-- feedback/reenvio pelo doador e gestão de administradores com proteção ao administrador principal.

-- 1. Campos de revisão nos estabelecimentos
ALTER TABLE public.establishments
  ADD COLUMN IF NOT EXISTS review_notes TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS establishments_status_created_idx
  ON public.establishments (status, created_at DESC, id DESC);

-- 2. Garantir tabela de auditoria de moderação e ampliar ações para incluir REJECT_ESTABLISHMENT
CREATE TABLE IF NOT EXISTS public.admin_moderation_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL,
  establishment_id UUID NOT NULL,
  establishment_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVE_ESTABLISHMENT', 'REJECT_ESTABLISHMENT', 'SUSPEND_ESTABLISHMENT')),
  previous_status public.establishment_status NOT NULL,
  new_status public.establishment_status NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (previous_status <> new_status)
);

CREATE INDEX IF NOT EXISTS admin_moderation_audit_recent
  ON public.admin_moderation_audit (created_at DESC, id DESC);
ALTER TABLE public.admin_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_moderation_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_moderation_audit TO service_role;

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'admin_moderation_audit'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%action%'
  LOOP
    EXECUTE format('ALTER TABLE public.admin_moderation_audit DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END
$$;

ALTER TABLE public.admin_moderation_audit
  ADD CONSTRAINT admin_moderation_audit_action_check
  CHECK (action IN ('APPROVE_ESTABLISHMENT', 'REJECT_ESTABLISHMENT', 'SUSPEND_ESTABLISHMENT'));

-- 3. Atualizar RPC transacional moderate_establishment preservando assinatura e search_path seguro
CREATE OR REPLACE FUNCTION public.moderate_establishment(
  p_actor_id UUID,
  p_establishment_id UUID,
  p_action TEXT,
  p_reason TEXT,
  p_previous_status public.establishment_status
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.establishments%ROWTYPE;
  audit public.admin_moderation_audit%ROWTYPE;
  next_status public.establishment_status;
  trimmed_reason TEXT := btrim(p_reason);
  next_review_notes TEXT;
BEGIN
  PERFORM id FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'FORBIDDEN');
  END IF;

  IF trimmed_reason IS NULL OR char_length(trimmed_reason) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Invalid moderation reason' USING ERRCODE = '22023';
  END IF;

  CASE p_action
    WHEN 'APPROVE_ESTABLISHMENT' THEN
      next_status := 'APPROVED';
      next_review_notes := NULL;
    WHEN 'REJECT_ESTABLISHMENT' THEN
      next_status := 'REJECTED';
      next_review_notes := trimmed_reason;
    WHEN 'SUSPEND_ESTABLISHMENT' THEN
      next_status := 'SUSPENDED';
      next_review_notes := trimmed_reason;
    ELSE
      RAISE EXCEPTION 'Invalid moderation action' USING ERRCODE = '22023';
  END CASE;

  SELECT * INTO target FROM public.establishments WHERE id = p_establishment_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'NOT_FOUND');
  END IF;
  IF target.status IS DISTINCT FROM p_previous_status OR target.status = next_status THEN
    RETURN jsonb_build_object('outcome', 'CONFLICT');
  END IF;

  INSERT INTO public.admin_moderation_audit
    (actor_id, establishment_id, establishment_name, action, previous_status, new_status, reason)
  VALUES
    (p_actor_id, target.id, target.name, p_action, target.status, next_status, trimmed_reason)
  RETURNING * INTO audit;

  UPDATE public.establishments
  SET
    status = next_status,
    review_notes = next_review_notes,
    reviewed_at = audit.created_at,
    updated_at = audit.created_at
  WHERE id = target.id;

  RETURN jsonb_build_object('outcome', 'UPDATED', 'entry', jsonb_build_object(
    'id', audit.id,
    'actorId', audit.actor_id,
    'establishmentId', audit.establishment_id,
    'establishmentName', audit.establishment_name,
    'action', audit.action,
    'previousStatus', audit.previous_status,
    'newStatus', audit.new_status,
    'reason', audit.reason,
    'createdAt', audit.created_at
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.moderate_establishment(UUID, UUID, TEXT, TEXT, public.establishment_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_establishment(UUID, UUID, TEXT, TEXT, public.establishment_status) TO service_role;

-- 4. Administrador principal na tabela public.users (apenas 1 e protegido contra rebaixamento)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_primary_admin BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.users
SET is_primary_admin = TRUE
WHERE id = (
  SELECT id
  FROM public.users
  WHERE role = 'ADMIN' AND is_active = TRUE
  ORDER BY created_at ASC, id ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT 1 FROM public.users WHERE is_primary_admin = TRUE
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_primary_admin_must_be_admin'
      AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_primary_admin_must_be_admin
      CHECK (NOT is_primary_admin OR role = 'ADMIN');
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS users_single_primary_admin_idx
  ON public.users (is_primary_admin)
  WHERE is_primary_admin = TRUE;

-- 5. Auditoria de promoção e rebaixamento de administradores
CREATE TABLE IF NOT EXISTS public.admin_role_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES public.users(id),
  target_user_id UUID NOT NULL REFERENCES public.users(id),
  target_user_name VARCHAR(150) NOT NULL,
  target_user_email VARCHAR(255) NOT NULL,
  action VARCHAR(30) NOT NULL CHECK (action IN ('PROMOTE_TO_ADMIN', 'DEMOTE_FROM_ADMIN')),
  previous_role public.user_role NOT NULL,
  new_role public.user_role NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (previous_role <> new_role)
);

CREATE INDEX IF NOT EXISTS idx_admin_role_audit_created_at
  ON public.admin_role_audit (created_at DESC, id DESC);

ALTER TABLE public.admin_role_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_role_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_role_audit TO service_role;

-- 6. RPC para promover/rebaixar administradores garantindo proteção absoluta ao administrador principal
CREATE OR REPLACE FUNCTION public.manage_admin_user_role(
  p_actor_id UUID,
  p_target_user_id UUID,
  p_target_role TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target public.users%ROWTYPE;
  v_audit public.admin_role_audit%ROWTYPE;
  v_next_role public.user_role;
  v_action VARCHAR(30);
  v_reason TEXT := btrim(p_reason);
BEGIN
  PERFORM id FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active = TRUE
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'FORBIDDEN');
  END IF;

  IF v_reason IS NULL OR char_length(v_reason) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('outcome', 'INVALID_INPUT');
  END IF;

  IF p_target_role NOT IN ('ADMIN', 'DONOR', 'RECEIVER') THEN
    RETURN jsonb_build_object('outcome', 'INVALID_INPUT');
  END IF;
  v_next_role := p_target_role::public.user_role;

  SELECT * INTO v_target FROM public.users WHERE id = p_target_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'NOT_FOUND');
  END IF;

  IF v_target.role = v_next_role THEN
    RETURN jsonb_build_object('outcome', 'CONFLICT');
  END IF;

  IF v_target.role <> 'ADMIN' AND v_next_role <> 'ADMIN' THEN
    RETURN jsonb_build_object('outcome', 'INVALID_TRANSITION');
  END IF;

  IF v_target.role = 'ADMIN' AND v_next_role <> 'ADMIN' THEN
    IF v_target.is_primary_admin THEN
      RETURN jsonb_build_object('outcome', 'PRIMARY_ADMIN_PROTECTED');
    END IF;
    IF v_target.id = p_actor_id THEN
      RETURN jsonb_build_object('outcome', 'SELF_DEMOTION_FORBIDDEN');
    END IF;
  END IF;

  v_action := CASE
    WHEN v_next_role = 'ADMIN' THEN 'PROMOTE_TO_ADMIN'
    ELSE 'DEMOTE_FROM_ADMIN'
  END;

  UPDATE public.users
  SET role = v_next_role, updated_at = NOW()
  WHERE id = v_target.id;

  INSERT INTO public.admin_role_audit (
    actor_id, target_user_id, target_user_name, target_user_email,
    action, previous_role, new_role, reason
  )
  VALUES (
    p_actor_id, v_target.id, v_target.name, v_target.email,
    v_action, v_target.role, v_next_role, v_reason
  )
  RETURNING * INTO v_audit;

  RETURN jsonb_build_object(
    'outcome', 'UPDATED',
    'user', jsonb_build_object(
      'id', v_target.id,
      'name', v_target.name,
      'email', v_target.email,
      'role', v_next_role,
      'isActive', v_target.is_active
    ),
    'entry', jsonb_build_object(
      'id', v_audit.id,
      'actorId', v_audit.actor_id,
      'targetUserId', v_audit.target_user_id,
      'targetUserName', v_audit.target_user_name,
      'targetUserEmail', v_audit.target_user_email,
      'action', v_audit.action,
      'previousRole', v_audit.previous_role,
      'newRole', v_audit.new_role,
      'reason', v_audit.reason,
      'createdAt', v_audit.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.manage_admin_user_role(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_admin_user_role(UUID, UUID, TEXT, TEXT) TO service_role;
