-- AI ChangeGuard GitHub App Installations Schema (V3)
-- Persists GitHub App installations, repository permissions, and tenant/user ownership

CREATE TABLE IF NOT EXISTS github_installations (
    installation_id BIGINT PRIMARY KEY,
    owner_id VARCHAR(64),
    account_login VARCHAR(255) NOT NULL,
    account_type VARCHAR(64) NOT NULL DEFAULT 'User',
    repository_selection VARCHAR(64) NOT NULL DEFAULT 'all',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    permitted_repositories_json TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT fk_github_installations_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_github_installations_owner ON github_installations(owner_id);
CREATE INDEX IF NOT EXISTS idx_github_installations_active ON github_installations(active);

