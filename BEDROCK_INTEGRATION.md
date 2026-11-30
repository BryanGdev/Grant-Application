# AWS Bedrock AI Agent Integration Guide

## Overview

The Goodgrant application integrates with AWS Bedrock to provide AI-powered grant discovery, analysis, and proposal generation. This guide explains the integration architecture and how to use it.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│          Goodgrant Application (Next.js)            │
├─────────────────────────────────────────────────────┤
│  UI Components                                       │
│  ├── Grant Discovery Interface                      │
│  ├── Proposal Workspace                             │
│  └── AI Assistant Panel                             │
├─────────────────────────────────────────────────────┤
│  API Routes (/api/ai/bedrock)                       │
│  ├── POST /analyze-grant                            │
│  ├── POST /generate-proposal                        │
│  ├── POST /research-funder                          │
│  └── POST /invoke (custom prompts)                  │
├─────────────────────────────────────────────────────┤
│  Bedrock Service (src/lib/bedrock.ts)               │
│  ├── invokeBedrockAgent()                           │
│  ├── analyzeGrantOpportunity()                      │
│  ├── generateProposalDraft()                        │
│  └── researchFunderRequirements()                   │
├─────────────────────────────────────────────────────┤
│  AWS Bedrock Agents                                 │
│  ├── Grant Analysis Agent                           │
│  ├── Proposal Generation Agent                      │
│  └── Funder Research Agent                          │
└─────────────────────────────────────────────────────┘
```

## Configuration

### Environment Variables

Add these to `.env.local` for development or `.env.production` for production:

```env
# AWS Configuration
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_key_here
AWS_SECRET_ACCESS_KEY=your_secret_here

# Bedrock Agent Configuration
BEDROCK_AGENT_ID=your_agent_id_here
BEDROCK_AGENT_ALIAS_ID=TSTALIASID  # or your deployed alias ID
```

### AWS Credentials

Options for providing credentials:

1. **Environment Variables** (development)
   - Set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`

2. **IAM Role** (Elastic Beanstalk)
   - Attach IAM role to EC2 instance with Bedrock permissions

3. **AWS CLI Profile** (local development)
   - `aws configure` to set up credentials

4. **Cognito** (for client-side)
   - Implement AWS Cognito for temporary credentials

## API Endpoints

### 1. Analyze Grant Opportunity

**Endpoint:** `POST /api/ai/bedrock`

**Request:**
```json
{
  "action": "analyze-grant",
  "sessionId": "unique-session-id",
  "grantData": {
    "id": "GRANT001",
    "title": "Youth Mentoring & Community Resilience",
    "funder": "HHS",
    "amount": 500000,
    "deadline": "2024-12-15",
    "description": "...",
    "requirements": "..."
  },
  "organizationProfile": {
    "name": "Riverbend Youth",
    "type": "nonprofit",
    "mission": "Youth empowerment and community development",
    "budget": 2000000,
    "programs": ["mentoring", "education", "career-readiness"],
    "location": "Kentucky"
  }
}
```

**Response:**
```json
{
  "success": true,
  "result": "Match Score: 94/100\n\nKey Alignments:\n- Strong focus on youth development\n- Geographic fit with Kentucky focus\n- Budget alignment\n\nConcerns:\n- May need expanded documentation for community resilience component\n\nRecommendations:\n- Start proposal draft immediately\n- Gather letters of support from community partners",
  "sessionId": "unique-session-id"
}
```

### 2. Generate Proposal Draft

**Endpoint:** `POST /api/ai/bedrock`

**Request:**
```json
{
  "action": "generate-proposal",
  "sessionId": "unique-session-id",
  "grantDetails": {
    "title": "Youth Mentoring & Community Resilience",
    "amount": 500000,
    "duration": 24,
    "keywords": ["youth", "mentoring", "resilience"]
  },
  "organizationInfo": {
    "name": "Riverbend Youth",
    "established": 2010,
    "experience": "15 years of youth mentoring programs",
    "achievements": ["500+ students served", "95% completion rate"],
    "team": "12 full-time staff, 30+ volunteers"
  }
}
```

**Response:**
```json
{
  "success": true,
  "result": "GRANT PROPOSAL DRAFT\n\n1. EXECUTIVE SUMMARY\nRiverbend Youth respectfully requests $500,000 from [Funder] to expand our Youth Mentoring and Community Resilience program...\n\n2. STATEMENT OF NEED\n...",
  "sessionId": "unique-session-id"
}
```

### 3. Research Funder Requirements

**Endpoint:** `POST /api/ai/bedrock`

**Request:**
```json
{
  "action": "research-funder",
  "sessionId": "unique-session-id",
  "funderName": "Department of Health & Human Services",
  "grantType": "Youth Development"
}
```

**Response:**
```json
{
  "success": true,
  "result": "HHS YOUTH DEVELOPMENT GRANT REQUIREMENTS\n\n1. ELIGIBILITY\n- 501(c)(3) nonprofit status\n- Minimum 3 years operation\n- Experience with youth populations\n\n2. FUNDING RANGE\n$100,000 - $1,000,000\n\n3. TIMELINE\n...",
  "sessionId": "unique-session-id"
}
```

### 4. Custom Bedrock Agent Invocation

**Endpoint:** `POST /api/ai/bedrock`

**Request:**
```json
{
  "action": "invoke",
  "sessionId": "unique-session-id",
  "inputText": "What are the most common reasons grant proposals are rejected?"
}
```

**Response:**
```json
{
  "success": true,
  "result": "Common reasons for grant proposal rejection...",
  "sessionId": "unique-session-id"
}
```

## Frontend Integration Examples

### React Hook for Bedrock API

```typescript
import { useState } from 'react';

export function useBedrockAgent() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId] = useState(() => `session-${Date.now()}`);

  const invoke = async (action: string, params: Record<string, any>) => {
    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch('/api/ai/bedrock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          sessionId,
          ...params,
        }),
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const data = await response.json();
      return data.result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return { invoke, loading, error, sessionId };
}
```

### Using the Hook

```typescript
function GrantAnalysisPanel({ grant, organization }) {
  const { invoke, loading, error } = useBedrockAgent();

  const analyzeGrant = async () => {
    try {
      const analysis = await invoke('analyze-grant', {
        grantData: grant,
        organizationProfile: organization,
      });
      
      console.log('Grant Analysis:', analysis);
    } catch (err) {
      console.error('Analysis failed:', err);
    }
  };

  return (
    <div>
      <button onClick={analyzeGrant} disabled={loading}>
        {loading ? 'Analyzing...' : 'Analyze Grant'}
      </button>
      {error && <p style={{ color: 'red' }}>{error}</p>}
    </div>
  );
}
```

## Session Management

Each Bedrock agent invocation maintains a session for context:

- **Session ID**: Unique identifier for a conversation thread
- **Persistence**: Sessions allow multi-turn conversations
- **Context**: Previous exchanges inform subsequent responses

```typescript
const sessionId = `session-${userId}-${Date.now()}`;

// All subsequent calls use the same sessionId
const analysis1 = await invoke('analyze-grant', { sessionId, ... });
const analysis2 = await invoke('analyze-grant', { sessionId, ... });
// Agent remembers context from both calls
```

## Error Handling

```typescript
interface BedrockResponse {
  success: boolean;
  result?: string;
  error?: string;
  sessionId: string;
}

try {
  const response = await fetch('/api/ai/bedrock', {
    method: 'POST',
    body: JSON.stringify({ action, sessionId, ...params }),
  });

  const data: BedrockResponse = await response.json();
  
  if (!data.success) {
    throw new Error(data.error || 'Unknown error');
  }

  return data.result;
} catch (error) {
  // Handle errors
  console.error('Bedrock error:', error);
}
```

## Performance Optimization

### Caching

Cache agent responses for common queries:

```typescript
const cache = new Map<string, { result: string; timestamp: number }>();
const CACHE_TTL = 3600000; // 1 hour

function getCacheKey(action: string, params: any): string {
  return `${action}:${JSON.stringify(params)}`;
}

// Before calling agent
const cacheKey = getCacheKey(action, params);
const cached = cache.get(cacheKey);

if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
  return cached.result;
}

// Call agent and cache result
const result = await invokeBedrockAgent(...);
cache.set(cacheKey, { result, timestamp: Date.now() });
```

### Streaming Responses

For long-running operations, implement streaming:

```typescript
export async function* streamBedrockResponse(
  action: string,
  params: Record<string, any>
) {
  const response = await fetch('/api/ai/bedrock', {
    method: 'POST',
    body: JSON.stringify({ action, ...params }),
  });

  const reader = response.body?.getReader();
  if (!reader) throw new Error('Response body not readable');

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    yield new TextDecoder().decode(value);
  }
}
```

## Best Practices

1. **Session Management**
   - Use unique session IDs per user/request
   - Clean up old sessions periodically

2. **Error Handling**
   - Always check `success` field in response
   - Implement retry logic for failures
   - Log errors for debugging

3. **Rate Limiting**
   - Implement throttling for API calls
   - Cache frequent requests
   - Monitor Bedrock API quota

4. **Security**
   - Never expose agent ID in frontend code
   - Validate all inputs server-side
   - Use IAM roles instead of hardcoded credentials

5. **Testing**
   - Mock Bedrock responses in unit tests
   - Test error scenarios
   - Load test before production

## Troubleshooting

### "Bedrock Agent ID not configured"
- Check `.env.production` or environment variables
- Verify `BEDROCK_AGENT_ID` is set

### "No permissions to invoke agent"
- Verify IAM role has `bedrock:InvokeAgent` permission
- Check agent ARN in IAM policy

### Slow responses
- Check Bedrock API latency
- Implement caching
- Consider foundation model selection

### Session errors
- Ensure session IDs are unique
- Verify session ID format
- Check CloudWatch logs

## Documentation

- [AWS Bedrock Documentation](https://docs.aws.amazon.com/bedrock/)
- [Bedrock Agents API](https://docs.aws.amazon.com/bedrock/latest/userguide/agents.html)
- [AWS SDK for JavaScript](https://docs.aws.amazon.com/sdk-for-javascript/)
