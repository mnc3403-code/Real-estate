-- 017_create_login_logs.sql
-- Records every user/owner/admin login attempt in PostgreSQL.

CREATE TABLE IF NOT EXISTS login_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(120),
    role VARCHAR(30),
    status VARCHAR(30) NOT NULL DEFAULT 'success',
    ip_address VARCHAR(100),
    user_agent TEXT,
    logged_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS login_logs_user_id_idx ON login_logs(user_id, logged_in_at DESC);
CREATE INDEX IF NOT EXISTS login_logs_email_idx ON login_logs(LOWER(email), logged_in_at DESC);
CREATE INDEX IF NOT EXISTS login_logs_time_idx ON login_logs(logged_in_at DESC);
