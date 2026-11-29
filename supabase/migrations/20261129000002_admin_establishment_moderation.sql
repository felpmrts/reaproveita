CREATE TABLE public.admin_moderation_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL,
  establishment_id UUID NOT NULL,
  establishment_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVE_ESTABLISHMENT', 'SUSPEND_ESTABLISHMENT')),
  previous_status public.establishment_status NOT NULL,
  new_status public.establishment_status NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (previous_status <> new_status)
);

CREATE INDEX admin_moderation_audit_recent ON public.admin_moderation_audit (created_at DESC, id DESC);
ALTER TABLE public.admin_moderation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_moderation_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_moderation_audit TO service_role;

CREATE FUNCTION public.moderate_establishment(
  p_actor_id UUID, p_establishment_id UUID, p_action TEXT,
  p_reason TEXT, p_previous_status public.establishment_status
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
BEGIN
  PERFORM id FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'FORBIDDEN');
  END IF;

  CASE p_action
    WHEN 'APPROVE_ESTABLISHMENT' THEN next_status := 'APPROVED';
    WHEN 'SUSPEND_ESTABLISHMENT' THEN next_status := 'SUSPENDED';
    ELSE RAISE EXCEPTION 'Invalid moderation action' USING ERRCODE = '22023';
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
    (p_actor_id, target.id, target.name, p_action, target.status, next_status, btrim(p_reason))
  RETURNING * INTO audit;

  UPDATE public.establishments SET status = next_status, updated_at = audit.created_at WHERE id = target.id;
  RETURN jsonb_build_object('outcome', 'UPDATED', 'entry', jsonb_build_object(
    'id', audit.id, 'actorId', audit.actor_id, 'establishmentId', audit.establishment_id,
    'establishmentName', audit.establishment_name, 'action', audit.action,
    'previousStatus', audit.previous_status, 'newStatus', audit.new_status,
    'reason', audit.reason, 'createdAt', audit.created_at
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.moderate_establishment(UUID, UUID, TEXT, TEXT, public.establishment_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_establishment(UUID, UUID, TEXT, TEXT, public.establishment_status) TO service_role;

CREATE FUNCTION public.prevent_suspended_establishment_activity()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  current_status public.establishment_status;
BEGIN
  IF TG_TABLE_NAME = 'food_batches' THEN
    SELECT status INTO current_status FROM public.establishments
    WHERE id = NEW.establishment_id FOR SHARE;
  ELSE
    SELECT e.status INTO current_status
    FROM public.establishments e JOIN public.food_batches b ON b.establishment_id = e.id
    WHERE b.id = NEW.batch_id FOR SHARE OF e;
  END IF;
  IF current_status = 'SUSPENDED' THEN
    RAISE EXCEPTION 'Establishment is suspended' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER block_reservations_for_suspended_establishments
BEFORE INSERT ON public.food_batch_reservations
FOR EACH ROW EXECUTE FUNCTION public.prevent_suspended_establishment_activity();

CREATE TRIGGER block_publications_for_suspended_establishments
BEFORE INSERT ON public.food_batches
FOR EACH ROW EXECUTE FUNCTION public.prevent_suspended_establishment_activity();
