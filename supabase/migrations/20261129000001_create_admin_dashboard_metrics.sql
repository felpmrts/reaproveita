CREATE FUNCTION public.get_admin_dashboard_metrics()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'publishedOffersCount', (SELECT count(*) FROM public.food_batches),
    'reservationsCount', count(*),
    'completedReservationsCount', count(*) FILTER (WHERE status = 'COMPLETED'),
    'rescuedUnits', coalesce(sum(quantity) FILTER (WHERE status = 'COMPLETED'), 0)
  )
  FROM public.food_batch_reservations;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_metrics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_metrics() TO service_role;
