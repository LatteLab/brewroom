BEGIN;
-- Auth.js Drizzle adapter tables for Google and one-time email links (JWT sessions).
CREATE TABLE IF NOT EXISTS "user" (
  id text PRIMARY KEY, name text, email text UNIQUE, "emailVerified" timestamp, image text
);
CREATE TABLE IF NOT EXISTS account (
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  type text NOT NULL, provider text NOT NULL, "providerAccountId" text NOT NULL,
  refresh_token text, access_token text, expires_at integer, token_type text,
  scope text, id_token text, session_state text, PRIMARY KEY (provider, "providerAccountId")
);
CREATE TABLE IF NOT EXISTS "verificationToken" (
  identifier text NOT NULL, token text NOT NULL, expires timestamp NOT NULL,
  PRIMARY KEY (identifier, token)
);
CREATE TABLE IF NOT EXISTS course_instructors (
  email text PRIMARY KEY CHECK (email = lower(trim(email)))
);
CREATE TABLE IF NOT EXISTS students (
  email text PRIMARY KEY CHECK (email = lower(trim(email))),
  team integer CHECK (team BETWEEN 1 AND 10)
);
CREATE TABLE IF NOT EXISTS course_content (
  id integer PRIMARY KEY CHECK (id = 1), revision integer NOT NULL,
  draft jsonb NOT NULL, published jsonb NOT NULL
);

-- Course reads and writes run on the server through the table owner's connection.
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE account ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verificationToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_instructors ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_content ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "user", account, "verificationToken", students, course_content, course_instructors FROM PUBLIC;
-- Supabase may grant these API roles privileges by default. Docker Postgres has neither role.
DO $$
DECLARE api_role name;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format(
      'REVOKE ALL ON TABLE "user", account, "verificationToken", students, course_content, course_instructors FROM %I',
      api_role
    );
  END LOOP;
END;
$$;
COMMIT;
