-- Local version of Bedrock tables (without Supabase auth dependencies)
-- Drop existing tables if they exist (for testing)
DROP TABLE IF EXISTS conversation_feedback CASCADE;
DROP TABLE IF EXISTS conversation_settings CASCADE;
DROP TABLE IF EXISTS conversation_documents CASCADE;
DROP TABLE IF EXISTS grant_recommendations CASCADE;
DROP TABLE IF EXISTS conversation_messages CASCADE;
DROP TABLE IF EXISTS conversations CASCADE;

-- Create conversations table for storing user-agent interactions
CREATE TABLE conversations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  title TEXT NOT NULL,
  bedrock_session_id TEXT NOT NULL,
  status VARCHAR(50) DEFAULT 'active', -- active, archived, deleted
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_conversations_user_id ON conversations(user_id);
CREATE INDEX idx_conversations_organization_id ON conversations(organization_id);
CREATE INDEX idx_conversations_created_at ON conversations(created_at DESC);

-- Create conversation messages table
CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  conversation_id TEXT NOT NULL,
  role VARCHAR(20) NOT NULL, -- 'user', 'assistant'
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}', -- Store any additional data like sources, citations
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_messages_conversation_id ON conversation_messages(conversation_id);
CREATE INDEX idx_messages_created_at ON conversation_messages(created_at DESC);

-- Create grant recommendations table
CREATE TABLE grant_recommendations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  conversation_id TEXT NOT NULL,
  grant_id TEXT NOT NULL, -- Grant.gov opportunity ID
  title TEXT NOT NULL,
  agency TEXT,
  estimated_funding TEXT,
  deadline DATE,
  match_score INTEGER, -- 0-100
  match_analysis JSONB, -- Detailed analysis from Bedrock
  status VARCHAR(50) DEFAULT 'pending', -- pending, interested, applied, awarded
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_recommendations_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_recommendations_conversation_id ON grant_recommendations(conversation_id);
CREATE INDEX idx_recommendations_match_score ON grant_recommendations(match_score DESC);
CREATE INDEX idx_recommendations_status ON grant_recommendations(status);

-- Create uploaded documents table
CREATE TABLE conversation_documents (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  conversation_id TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  s3_key TEXT NOT NULL,
  s3_bucket TEXT NOT NULL,
  document_type VARCHAR(50), -- 'proposal', 'budget', 'audit', 'other'
  file_size BIGINT,
  content_summary TEXT, -- AI-generated summary
  processed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_documents_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_documents_conversation_id ON conversation_documents(conversation_id);
CREATE INDEX idx_documents_created_at ON conversation_documents(created_at DESC);

-- Create feedback/learning table
CREATE TABLE conversation_feedback (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  conversation_id TEXT NOT NULL,
  recommendation_id TEXT,
  feedback_type VARCHAR(50), -- 'helpful', 'not_helpful', 'outcome', 'issue'
  rating INTEGER, -- 1-5
  comment TEXT,
  outcome_data JSONB DEFAULT '{}', -- Track if grant was won, etc
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_recommendation FOREIGN KEY (recommendation_id) REFERENCES grant_recommendations(id) ON DELETE SET NULL
);

CREATE INDEX idx_feedback_conversation_id ON conversation_feedback(conversation_id);
CREATE INDEX idx_feedback_feedback_type ON conversation_feedback(feedback_type);

-- Create conversation context settings
CREATE TABLE conversation_settings (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  conversation_id TEXT NOT NULL UNIQUE,
  organization_profile JSONB, -- Organization info, mission, focus areas
  preferences JSONB DEFAULT '{}', -- User preferences for recommendations
  bedrock_model TEXT DEFAULT 'anthropic.claude-3-5-haiku-20241022-v1:0',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_settings_conversation_id ON conversation_settings(conversation_id);
