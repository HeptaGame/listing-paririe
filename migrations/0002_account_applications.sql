-- Candidatures de compte en attente de validation par un administrateur.
CREATE TABLE IF NOT EXISTS account_applications (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    username       TEXT NOT NULL UNIQUE,
    password_hash  TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_application_sessions (
    token         TEXT PRIMARY KEY,
    application_id INTEGER NOT NULL REFERENCES account_applications(id) ON DELETE CASCADE,
    expires_at    TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_application_sessions_application_id
    ON account_application_sessions(application_id);
CREATE INDEX IF NOT EXISTS idx_application_sessions_expires_at
    ON account_application_sessions(expires_at);

CREATE TABLE IF NOT EXISTS app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT INTO app_settings (key, value)
VALUES ('application_message', 'Votre demande de compte est en attente de validation par un administrateur.')
ON CONFLICT(key) DO NOTHING;
