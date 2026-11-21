-- AI ChangeGuard Core Relational Schema Baseline (V1)
-- Stores connected repositories, tracked pull requests, and analysis runs

CREATE TABLE IF NOT EXISTS repositories (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    repository_path VARCHAR(1024) NOT NULL,
    default_branch VARCHAR(128) NOT NULL DEFAULT 'main',
    description VARCHAR(1024),
    status VARCHAR(64) NOT NULL DEFAULT 'CONNECTED',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    settings_json TEXT
);

CREATE TABLE IF NOT EXISTS pull_requests (
    id VARCHAR(64) PRIMARY KEY,
    repository_id VARCHAR(64) NOT NULL,
    repository_full_name VARCHAR(255) NOT NULL,
    pr_number INT NOT NULL,
    title VARCHAR(512) NOT NULL,
    base_ref VARCHAR(255) NOT NULL,
    base_sha VARCHAR(64) NOT NULL,
    head_ref VARCHAR(255) NOT NULL,
    head_sha VARCHAR(64) NOT NULL,
    author_login VARCHAR(128),
    state VARCHAR(32) NOT NULL DEFAULT 'OPEN',
    latest_run_id VARCHAR(64),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS analysis_runs (
    id VARCHAR(64) PRIMARY KEY,
    repository_path VARCHAR(1024) NOT NULL,
    base_revision VARCHAR(64) NOT NULL,
    target_revision VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    stage VARCHAR(64) NOT NULL,
    progress_percent INT NOT NULL DEFAULT 0,
    error_message VARCHAR(2048),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_repositories_status ON repositories(status);
CREATE INDEX IF NOT EXISTS idx_pull_requests_repo ON pull_requests(repository_id);
CREATE INDEX IF NOT EXISTS idx_pull_requests_state ON pull_requests(state);
CREATE INDEX IF NOT EXISTS idx_analysis_runs_status ON analysis_runs(status);

