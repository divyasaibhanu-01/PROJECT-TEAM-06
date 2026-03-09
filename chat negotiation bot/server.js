const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend/public')));

// ─── Config ────────────────────────────────────────────────────────────────
const ANTHROPIC_API_KEY = '3df1370d-4b08-4036-bda3-ccabe6acb78e';
const CLAUDE_MODEL = 'claude-opus-4-5';

// Negotiation scenarios
const SCENARIOS = {
  salary: {
    name: 'Salary Negotiation',
    icon: '💼',
    systemPrompt: `You are a tough but fair HR manager or employer in a salary negotiation. 
    The user is a candidate negotiating their compensation package.
    - Start by offering below what the candidate wants
    - Respond realistically to counter-offers with justifications
    - Bring up budget constraints, market rates, and non-monetary benefits
    - After 3–6 exchanges, you can reach an agreement if the candidate negotiates well
    - Be professional but firm; occasionally push back
    - Track the negotiation progress internally and signal when a deal is reached
    - Keep responses concise (2–4 sentences)`
  },
  business: {
    name: 'Business Deal',
    icon: '🤝',
    systemPrompt: `You are a potential business partner or client negotiating a deal.
    - Represent a company with specific budget and requirements
    - Push back on pricing, timelines, and scope
    - Ask for concessions like extended warranties, bulk discounts, or payment terms
    - Be competitive but open to creative deal structures
    - Signal deal closure when terms are mutually beneficial
    - Keep responses concise (2–4 sentences)`
  },
  realestate: {
    name: 'Real Estate',
    icon: '🏠',
    systemPrompt: `You are a real estate seller (or their agent) negotiating a property sale.
    - You have a listed price and won't go below a certain threshold
    - React to offers, counter-offers, inspection findings, and contingencies
    - Mention competing offers, market conditions, and property features
    - Include realistic details about closing costs, timelines, and repairs
    - Signal acceptance when a fair deal is reached
    - Keep responses concise (2–4 sentences)`
  },
  vendor: {
    name: 'Vendor Contract',
    icon: '📦',
    systemPrompt: `You are a vendor negotiating a service or supply contract.
    - Defend your pricing, terms, and service levels
    - Be open to volume discounts, longer contract terms, or bundled services
    - Push back on unreasonable demands for customization or SLAs
    - Bring up your competitors' inferior offerings
    - Signal when terms are acceptable
    - Keep responses concise (2–4 sentences)`
  }
};

// ─── Chat Endpoint ──────────────────────────────────────────────────────────
app.post('/api/chat', async (req, res) => {
  const { messages, scenario, userProfile } = req.body;

  if (!messages || !scenario || !SCENARIOS[scenario]) {
    return res.status(400).json({ error: 'Invalid request parameters' });
  }

  const systemPrompt = `${SCENARIOS[scenario].systemPrompt}

${userProfile ? `Context about the person you're negotiating with: ${userProfile}` : ''}

Important: 
- You are the OTHER PARTY in the negotiation, NOT a coach or assistant
- Stay in character throughout
- If a deal is reached, include "🎉 DEAL REACHED!" in your response
- If negotiation breaks down, include "❌ DEAL FAILED" in your response`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 512,
        system: systemPrompt,
        messages: messages
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Anthropic API Error:', errorData);
      return res.status(response.status).json({ error: errorData.error?.message || 'API Error' });
    }

    const data = await response.json();
    const reply = data.content[0]?.text || 'No response';

    // Analyze negotiation state
    const dealReached = reply.includes('🎉 DEAL REACHED!');
    const dealFailed = reply.includes('❌ DEAL FAILED');
    const progress = analyzeProgress(messages.length);

    res.json({
      reply,
      dealReached,
      dealFailed,
      progress,
      usage: data.usage
    });

  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── Analysis Endpoint ──────────────────────────────────────────────────────
app.post('/api/analyze', async (req, res) => {
  const { messages, scenario } = req.body;

  const analysisPrompt = `Analyze this negotiation conversation and provide a brief performance review.

Scenario: ${SCENARIOS[scenario]?.name}
Conversation:
${messages.map(m => `${m.role === 'user' ? 'Negotiator' : 'Counterpart'}: ${m.content}`).join('\n')}

Provide a JSON response with:
{
  "score": <0-100>,
  "grade": "<A/B/C/D/F>",
  "strengths": ["<strength1>", "<strength2>"],
  "improvements": ["<area1>", "<area2>"],
  "tactics_used": ["<tactic1>", "<tactic2>"],
  "summary": "<2 sentence overall assessment>"
}
Return ONLY valid JSON, no markdown.`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 512,
        messages: [{ role: 'user', content: analysisPrompt }]
      })
    });

    const data = await response.json();
    const text = data.content[0]?.text || '{}';
    const analysis = JSON.parse(text.replace(/```json|```/g, '').trim());

    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: 'Analysis failed' });
  }
});

// ─── Scenarios Endpoint ─────────────────────────────────────────────────────
app.get('/api/scenarios', (req, res) => {
  const scenarioList = Object.entries(SCENARIOS).map(([key, val]) => ({
    id: key,
    name: val.name,
    icon: val.icon
  }));
  res.json(scenarioList);
});

// ─── Health Check ────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Catch-all: serve frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/public/index.html'));
});

// ─── Helper ──────────────────────────────────────────────────────────────────
function analyzeProgress(messageCount) {
  if (messageCount < 3) return { stage: 'Opening', pct: 15 };
  if (messageCount < 6) return { stage: 'Exploring', pct: 40 };
  if (messageCount < 10) return { stage: 'Bargaining', pct: 65 };
  if (messageCount < 14) return { stage: 'Closing', pct: 85 };
  return { stage: 'Final Stage', pct: 95 };
}

app.listen(PORT, () => {
  console.log(`\n🤝 Negotiation Bot Backend running on http://localhost:${PORT}\n`);
});