-- Create conversations table for storing user-agent interactions
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  organization_id UUID NOT NULL,
  title TEXT NOT NULL,
  bedrock_session_id TEXT NOT NULL,
  status VARCHAR(50) DEFAULT 'active', -- active, archived, deleted
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_conversations_user FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX idx_conversations_user_id ON conversations(user_id);
CREATE INDEX idx_conversations_organization_id ON conversations(organization_id);
CREATE INDEX idx_conversations_created_at ON conversations(created_at DESC);

-- Create conversation messages table
CREATE TABLE IF NOT EXISTS conversation_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  role VARCHAR(20) NOT NULL, -- 'user', 'assistant'
  content TEXT NOT NULL,
  metadata JSONB DEFAULT '{}', -- Store any additional data like sources, citations
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_messages_conversation_id ON conversation_messages(conversation_id);
CREATE INDEX idx_messages_created_at ON conversation_messages(created_at DESC);

-- Create grant recommendations table
CREATE TABLE IF NOT EXISTS grant_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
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
CREATE TABLE IF NOT EXISTS conversation_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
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
CREATE TABLE IF NOT EXISTS conversation_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL,
  recommendation_id UUID,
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
CREATE TABLE IF NOT EXISTS conversation_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL UNIQUE,
  organization_profile JSONB, -- Organization info, mission, focus areas
  preferences JSONB DEFAULT '{}', -- User preferences for recommendations
  bedrock_model TEXT DEFAULT 'amazon.nova-pro-v1:0',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX idx_settings_conversation_id ON conversation_settings(conversation_id);

-- Enable RLS for multi-tenancy
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE grant_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_settings ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (assuming you have auth.users table with id column)
CREATE POLICY "Users can view own conversations" 
  ON conversations FOR SELECT 
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert own conversations" 
  ON conversations FOR INSERT 
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can view own conversation messages" 
  ON conversation_messages FOR SELECT 
  USING (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));

CREATE POLICY "Users can insert own conversation messages" 
  ON conversation_messages FOR INSERT 
  WITH CHECK (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));

-- Similar policies for other tables
CREATE POLICY "Users can view own recommendations" 
  ON grant_recommendations FOR SELECT 
  USING (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));

CREATE POLICY "Users can view own documents" 
  ON conversation_documents FOR SELECT 
  USING (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));

CREATE POLICY "Users can view own feedback" 
  ON conversation_feedback FOR SELECT 
  USING (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));

CREATE POLICY "Users can view own settings" 
  ON conversation_settings FOR SELECT 
  USING (conversation_id IN (
    SELECT id FROM conversations WHERE user_id = auth.uid()
  ));
