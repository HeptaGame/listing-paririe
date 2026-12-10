-- Migration 0001: Schéma initial Listing Prairie
-- Toutes les dates sont stockées en TEXT ISO 8601.
-- Les booléens sont des INTEGER 0/1.
-- Les montants sont stockés en centimes (INTEGER) pour éviter les erreurs de float.

-- Utilisateurs
CREATE TABLE IF NOT EXISTS users (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    username       TEXT NOT NULL UNIQUE,
    password_hash  TEXT NOT NULL,
    role           TEXT NOT NULL CHECK(role IN ('admin','editeur','lecteur')),
    created_at     TEXT DEFAULT (datetime('now')),
    updated_at     TEXT DEFAULT (datetime('now'))
);

-- Sessions (jeton aléatoire, cookie côté client)
CREATE TABLE IF NOT EXISTS sessions (
    token        TEXT PRIMARY KEY,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at   TEXT NOT NULL,
    created_at   TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- Statuts (modifiables sans déploiement)
CREATE TABLE IF NOT EXISTS statuts (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    nom       TEXT NOT NULL UNIQUE,
    couleur   TEXT,
    position  INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

-- Prairie
CREATE TABLE IF NOT EXISTS prairies (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    favori              INTEGER NOT NULL DEFAULT 0 CHECK(favori IN (0,1)),
    cours_eau           INTEGER NOT NULL DEFAULT 0 CHECK(cours_eau IN (0,1)),
    foret_proximite     INTEGER NOT NULL DEFAULT 0 CHECK(foret_proximite IN (0,1)),
    batiment            INTEGER NOT NULL DEFAULT 0 CHECK(batiment IN (0,1)),
    nom                 TEXT NOT NULL,
    proprietaire        TEXT,
    localite            TEXT,
    adresse             TEXT,
    superficie          TEXT,
    email               TEXT,
    description         TEXT,
    prix_cents          INTEGER,
    caution_cents       INTEGER,
    telephone           TEXT,
    dernier_contact     TEXT,
    derniere_visite     TEXT,
    province            TEXT,
    statut_id           INTEGER NOT NULL REFERENCES statuts(id) ON DELETE RESTRICT,
    attribution_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at          TEXT DEFAULT (datetime('now')),
    updated_at          TEXT DEFAULT (datetime('now')),
    created_by          INTEGER REFERENCES users(id),
    updated_by          INTEGER REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_prairies_statut_id ON prairies(statut_id);
CREATE INDEX IF NOT EXISTS idx_prairies_attribution_user_id ON prairies(attribution_user_id);

-- Historique des modifications (une ligne par champ modifié)
CREATE TABLE IF NOT EXISTS historique (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    prairie_id      INTEGER NOT NULL REFERENCES prairies(id) ON DELETE CASCADE,
    utilisateur_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action          TEXT NOT NULL CHECK(action IN ('create','update','delete')),
    champ           TEXT NOT NULL,
    valeur_avant    TEXT,
    valeur_apres    TEXT,
    created_at      TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_historique_prairie_id ON historique(prairie_id);
CREATE INDEX IF NOT EXISTS idx_historique_created_at ON historique(created_at);

-- Données de seed

-- Statuts initiaux (ordre = position des colonnes Kanban)
INSERT INTO statuts (nom, couleur, position) VALUES
    ('À appeler', '#ef4444', 0),
    ('Non disponible', '#9ca3af', 1),
    ('Disponible en 2027', '#3b82f6', 2),
    ('Disponible en 2028', '#10b981', 3),
    ('Déjà été', '#6b7280', 4)
ON CONFLICT(nom) DO NOTHING;

-- Le premier utilisateur admin doit être créé après le déploiement
-- (via l'interface d'administration ou une commande SQL directe).
-- Aucun utilisateur n'est seedé par défaut pour éviter un mot de passe en dur.