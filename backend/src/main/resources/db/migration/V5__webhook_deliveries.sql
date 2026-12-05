-- AI ChangeGuard Webhook Delivery Deduplication Schema (V5)
-- Persists processed GitHub X-GitHub-Delivery IDs for idempotent webhook handling across restarts

CREATE TABLE IF NOT EXISTS webhook_deliveries (
    delivery_id VARCHAR(128) PRIMARY KEY,
    event_type VARCHAR(64) NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_received ON webhook_deliveries(received_at);
