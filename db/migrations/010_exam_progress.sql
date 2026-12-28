-- Private, server-managed exam drafts and advisory focus signals.
CREATE TABLE IF NOT EXISTS exam_progress (
 user_id text NOT NULL,
 attempt_id text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('practice','standard','advanced')),
 record jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, attempt_id)
);
CREATE INDEX IF NOT EXISTS exam_progress_updated_idx ON exam_progress(updated_at DESC);
ALTER TABLE exam_progress ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON exam_progress FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
  REVOKE ALL ON exam_progress FROM authenticated;
 END IF;
END $$;
