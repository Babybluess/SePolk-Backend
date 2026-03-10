-- AI Guardian Database Initialization
-- Run automatically on first PostgreSQL container start

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- For fuzzy text search

-- Create enum types
DO $$ BEGIN
  CREATE TYPE scan_status AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE risk_level AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_severity AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE alert_type AS ENUM ('exploit', 'liquidity', 'anomaly', 'rug_pull', 'phishing', 'honeypot');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE token_scan_status AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- contracts table
CREATE TABLE IF NOT EXISTS contracts (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contract_hash     VARCHAR(64) UNIQUE,
  contract_address  VARCHAR(42),
  contract_name     VARCHAR(100),
  source_code       TEXT,
  chain             VARCHAR(50) NOT NULL DEFAULT 'moonbeam',
  status            scan_status NOT NULL DEFAULT 'PENDING',
  security_score    INTEGER CHECK (security_score >= 0 AND security_score <= 100),
  risk_level        risk_level,
  issues            JSONB NOT NULL DEFAULT '[]',
  ai_analysis       JSONB,
  on_chain_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  tx_hash           VARCHAR(100),
  error_message     TEXT,
  job_id            VARCHAR(50),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contracts_status ON contracts(status);
CREATE INDEX IF NOT EXISTS idx_contracts_chain ON contracts(chain);
CREATE INDEX IF NOT EXISTS idx_contracts_risk_level ON contracts(risk_level);
CREATE INDEX IF NOT EXISTS idx_contracts_created_at ON contracts(created_at DESC);

-- tokens table
CREATE TABLE IF NOT EXISTS tokens (
  address             VARCHAR(42) PRIMARY KEY,
  chain               VARCHAR(50) NOT NULL DEFAULT 'moonbeam',
  name                VARCHAR(100),
  symbol              VARCHAR(20),
  risk_score          INTEGER CHECK (risk_score >= 0 AND risk_score <= 100),
  rug_pull_probability FLOAT CHECK (rug_pull_probability >= 0 AND rug_pull_probability <= 100),
  liquidity_safety    FLOAT,
  top10_holdings_pct  FLOAT,
  holder_count        INTEGER,
  buy_tax             FLOAT,
  sell_tax            FLOAT,
  is_mintable         BOOLEAN NOT NULL DEFAULT FALSE,
  is_renounced        BOOLEAN NOT NULL DEFAULT FALSE,
  is_honeypot         BOOLEAN NOT NULL DEFAULT FALSE,
  liquidity_locked    BOOLEAN NOT NULL DEFAULT FALSE,
  status              token_scan_status NOT NULL DEFAULT 'PENDING',
  ai_analysis         JSONB,
  error_message       TEXT,
  job_id              VARCHAR(50),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tokens_chain ON tokens(chain);
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);
CREATE INDEX IF NOT EXISTS idx_tokens_risk_score ON tokens(risk_score);

-- alerts table
CREATE TABLE IF NOT EXISTS alerts (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  type              alert_type NOT NULL,
  severity          alert_severity NOT NULL,
  title             VARCHAR(200) NOT NULL,
  message           TEXT NOT NULL,
  contract_address  VARCHAR(42),
  chain             VARCHAR(50),
  metadata          JSONB,
  acknowledged      BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at   TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts(severity);
CREATE INDEX IF NOT EXISTS idx_alerts_type ON alerts(type);
CREATE INDEX IF NOT EXISTS idx_alerts_contract ON alerts(contract_address);
CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_acknowledged ON alerts(acknowledged);

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_contracts_updated_at
  BEFORE UPDATE ON contracts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tokens_updated_at
  BEFORE UPDATE ON tokens
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Seed some sample alerts for demo
INSERT INTO alerts (type, severity, title, message, chain, metadata) VALUES
  ('exploit', 'CRITICAL', 'Reentrancy Attack Detected',
   'Suspicious recursive call pattern in DEX contract. Possible flash loan exploit.',
   'moonbeam', '{"txHash": "0xabc123", "contractAddress": "0x1a2b3c"}'),
  ('liquidity', 'HIGH', 'Unusual Liquidity Withdrawal',
   '$2.4M USDC removed from liquidity pool in single transaction.',
   'acala', '{"amount": "2400000", "token": "USDC"}'),
  ('anomaly', 'MEDIUM', 'Contract Ownership Transfer',
   'Admin key transferred to new unverified wallet address.',
   'astar', '{"oldOwner": "0xaaa", "newOwner": "0xbbb"}')
ON CONFLICT DO NOTHING;
