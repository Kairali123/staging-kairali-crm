-- Additive, explicit migration. Runtime GET requests never create or alter tables.
CREATE TABLE IF NOT EXISTS em_documents (
 id VARCHAR(160) PRIMARY KEY, kind VARCHAR(32) NOT NULL, payload LONGTEXT NOT NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), INDEX em_doc_kind(kind,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS em_contacts (
 campaign_id VARCHAR(36) NOT NULL, audience_version INT NOT NULL, email VARCHAR(254) NOT NULL,
 consent TINYINT NOT NULL, consent_at VARCHAR(64) NOT NULL, source VARCHAR(500) NOT NULL,
 PRIMARY KEY(campaign_id,audience_version,email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS em_suppressions (
 email VARCHAR(254) PRIMARY KEY, reason VARCHAR(32) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS em_jobs (
 id VARCHAR(64) PRIMARY KEY, campaign_id VARCHAR(36) NOT NULL, email VARCHAR(254) NOT NULL,
 status VARCHAR(24) NOT NULL, message_id VARCHAR(255) NULL, payload TEXT NOT NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), INDEX em_job_claim(status,updated_at), INDEX em_job_campaign(campaign_id), INDEX em_job_message(message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS em_events (
 id VARCHAR(64) PRIMARY KEY, campaign_id VARCHAR(36) NOT NULL, job_id VARCHAR(64) NOT NULL,
 event_type VARCHAR(24) NOT NULL, payload TEXT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), INDEX em_event_campaign(campaign_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS em_attempts (
 job_id VARCHAR(64) PRIMARY KEY, provider VARCHAR(24) NOT NULL,
 attempted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), INDEX em_attempt_window(provider,attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Rollback: disable /api/cron/email-workbench; revert feature commit.
-- Keep these tables for evidence. Do not drop marketing data automatically.
