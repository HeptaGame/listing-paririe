-- Migration 0003: Table de logs des actions administratives
-- Trace les actions des administrateurs et éditeurs (hors connexions/déconnexions)

CREATE TABLE IF NOT EXISTS logs_admin (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    utilisateur_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action          TEXT NOT NULL,
    ressource_type  TEXT,
    ressource_id    INTEGER,
    details         TEXT,
    created_at      TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_logs_admin_utilisateur_id ON logs_admin(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_logs_admin_created_at ON logs_admin(created_at);
CREATE INDEX IF NOT EXISTS idx_logs_admin_action ON logs_admin(action);
