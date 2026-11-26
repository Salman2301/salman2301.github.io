-- Sign-in for Claude's custom connector (oauth.ts): one-time codes, OAuth
-- codes and tokens. Each is stored by its SHA-256 only, never in clear, and
-- opens one workspace. Expired rows are deleted whenever tokens are issued.
--
-- To sign Claude out everywhere: DELETE FROM auth;
CREATE TABLE IF NOT EXISTS auth (
  hash         TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,            -- signin | code | access | refresh
  workspace    TEXT NOT NULL,
  client_id    TEXT NOT NULL DEFAULT '',
  redirect_uri TEXT NOT NULL DEFAULT '',
  challenge    TEXT NOT NULL DEFAULT '', -- PKCE, for kind = code
  scope        TEXT NOT NULL DEFAULT '',
  grant_id     TEXT NOT NULL DEFAULT '', -- one sign-in's access and refresh tokens share it
  expires_at   INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_by_expiry ON auth (expires_at);
