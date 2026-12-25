-- Anyone could send any number of messages. Ratings that choose Housing count toward
-- Gary Home's public score, so one script could change that score or fill the table.
--
-- Count new messages in one-hour periods: 10 from one connection, and 60 from everyone
-- together. Several customers can share one connection, such as an office's Wi-Fi.
CREATE TABLE customer_connect.submission_counts (
  source bytea PRIMARY KEY,
  started_at timestamptz NOT NULL,
  sent integer NOT NULL
);

-- An address is kept only as a keyed fingerprint, until the first new message after its
-- hour ends. The key never leaves the database.
CREATE TABLE customer_connect.submission_key (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  key text NOT NULL DEFAULT gen_random_uuid()::text || gen_random_uuid()::text
);
INSERT INTO customer_connect.submission_key DEFAULT VALUES;

ALTER TABLE customer_connect.submission_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_connect.submission_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON customer_connect.submission_counts, customer_connect.submission_key FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION customer_connect.count_submission(p_source bytea) RETURNS integer
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO customer_connect.submission_counts AS c (source, started_at, sent) VALUES (p_source, clock_timestamp(), 1)
  ON CONFLICT (source) DO UPDATE SET
    started_at = CASE WHEN c.started_at <= excluded.started_at - interval '1 hour' THEN excluded.started_at ELSE c.started_at END,
    sent = CASE WHEN c.started_at <= excluded.started_at - interval '1 hour' THEN 1 ELSE c.sent + 1 END
  RETURNING sent;
$$;

-- The hour starts with the first message and later attempts do not extend it, so waiting is
-- always enough. A connection over its own limit does not use up the shared one.
CREATE FUNCTION customer_connect.allow_submission(p_address text) RETURNS boolean
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_address inet; v_network text; v_sent integer := 0;
BEGIN
  BEGIN
    v_address := nullif(trim(p_address), '')::inet;
  EXCEPTION WHEN invalid_text_representation THEN v_address := NULL;
  END;
  DELETE FROM customer_connect.submission_counts WHERE source IN (
    SELECT c.source FROM customer_connect.submission_counts c
    WHERE c.started_at <= clock_timestamp() - interval '1 hour' FOR UPDATE SKIP LOCKED);
  -- One IPv6 connection can use every address in its /64 block. Without a readable
  -- address, only the shared limit applies.
  v_network := CASE family(v_address) WHEN 4 THEN host(v_address) WHEN 6 THEN network(set_masklen(v_address, 64))::text END;
  IF v_network IS NOT NULL THEN
    SELECT customer_connect.count_submission(sha256(convert_to(k.key || v_network, 'UTF8'))) INTO v_sent FROM customer_connect.submission_key k;
    IF v_sent > 10 THEN RETURN false; END IF;
  END IF;
  RETURN customer_connect.count_submission('all') <= 60;
END;
$$;
REVOKE ALL ON FUNCTION customer_connect.count_submission(bytea), customer_connect.allow_submission(text) FROM PUBLIC, anon, authenticated, service_role;
