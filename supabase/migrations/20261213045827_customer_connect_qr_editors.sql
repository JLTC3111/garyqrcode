CREATE TABLE public.customer_connect_qr_editors (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT false
);

ALTER TABLE public.customer_connect_qr_editors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customer_connect_qr_editors FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (user_id, active) ON public.customer_connect_qr_editors TO authenticated;

CREATE POLICY customer_connect_read_own_active_qr_grant
ON public.customer_connect_qr_editors FOR SELECT TO authenticated
USING (active AND user_id = (SELECT auth.uid()));
