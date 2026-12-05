-- AI ChangeGuard GitHub App Callback State Schema (V4)
-- Stores short-lived, single-use cryptographic state tokens bound to the initiating user

CREATE TABLE IF NOT EXISTS github_callback_states (
    state_hash VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT fk_github_callback_states_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_github_callback_states_user ON github_callback_states(user_id);
CREATE INDEX IF NOT EXISTS idx_github_callback_states_expires ON github_callback_states(expires_at);
