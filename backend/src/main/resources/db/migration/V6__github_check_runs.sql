-- AI ChangeGuard GitHub Check Run Publication State Schema (V6)
-- Persists Check Run IDs, publication status, and retry metadata per (repository_full_name, head_sha, check_name)

CREATE TABLE IF NOT EXISTS github_check_runs (
    id VARCHAR(64) PRIMARY KEY,
    installation_id BIGINT NOT NULL,
    owner_id VARCHAR(64) NOT NULL,
    repository_full_name VARCHAR(255) NOT NULL,
    pull_request_number INT NOT NULL,
    head_sha VARCHAR(64) NOT NULL,
    run_id VARCHAR(64) NOT NULL,
    check_run_id BIGINT,
    check_name VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL,
    conclusion VARCHAR(32),
    publication_state VARCHAR(32) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    last_error VARCHAR(2048),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_github_check_runs_repo_sha_name UNIQUE (repository_full_name, head_sha, check_name)
);

CREATE INDEX IF NOT EXISTS idx_github_check_runs_run ON github_check_runs(run_id);
CREATE INDEX IF NOT EXISTS idx_github_check_runs_pub_state ON github_check_runs(publication_state);
