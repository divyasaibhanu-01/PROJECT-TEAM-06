// ─── State ────────────────────────────────────────────────────────────────
const state = {
  scenario: 'salary',
  messages: [],
  isLoading: false,
  started: false,
  dealsWon: 0,
  exchanges: 0
};

const API = ''; // relative — works when frontend served by backend

const SCENARIO_NAMES = {
  salary: 'Salary Negotiation',
  business: 'Business Deal',
  realestate: 'Real Estate Deal',
  vendor: 'Vendor Contract'
};

const OPENERS = {
  salary: "Hello! I'm reviewing candidates for the senior position. Before we discuss compensation, can you walk me through your salary expectations and what makes you worth that number?",
  business: "Thanks for reaching out. We're interested in exploring a potential partnership, but I'll be direct — we have a tight budget and high expectations. What's your initial proposal?",
  realestate: "Welcome! I represent the sellers of the property at 4821 Maple Drive. The listed price is $485,000. Are you prepared to make an offer today?",
  vendor: "Good morning. We're currently reviewing our vendor contracts. Your competitors have been very aggressive on pricing lately. Why should we continue with you at current rates?"
};

// ─── Scenario Select ──────────────────────────────────────────────────────
function selectScenario(id) {
  state.scenario = id;
  document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-scenario="${id}"]`).classList.add('active');
  document.getElementById('chatTitle').textContent = SCENARIO_NAMES[id];
  if (!state.started) return;
  resetChat();
}

// ─── Start ────────────────────────────────────────────────────────────────
function startNegotiation() {
  state.messages = [];
  state.started = true;
  state.isLoading = false;

  const wrap = document.getElementById('messagesWrap');
  wrap.innerHTML = '';

  document.getElementById('welcomeState')?.remove();
  document.getElementById('quickReplies').style.display = 'flex';
  document.getElementById('stagePill').style.display = 'block';
  document.getElementById('sendBtn').disabled = false;

  const opener = OPENERS[state.scenario];
  const aiMsg = { role: 'assistant', content: opener };
  state.messages.push(aiMsg);
  appendMessage('ai', opener, false);
  updateProgress(1);
  showToast('Negotiation started! Make your opening move.', 'success');
}

// ─── Send Message ─────────────────────────────────────────────────────────
async function sendMessage() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text || state.isLoading) return;
  if (!state.started) { showToast('Click "Start Negotiation" first!', 'error'); return; }

  input.value = '';
  input.style.height = 'auto';
  state.isLoading = true;

  const userMsg = { role: 'user', content: text };
  state.messages.push(userMsg);
  appendMessage('user', text);
  state.exchanges++;
  document.getElementById('statMsgs').textContent = state.exchanges;

  // Typing indicator
  const typingId = 'typing-' + Date.now();
  appendTyping(typingId);
  document.getElementById('sendBtn').disabled = true;

  try {
    const profile = document.getElementById('profileInput').value.trim();
    const res = await fetch(`${API}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: state.messages,
        scenario: state.scenario,
        userProfile: profile
      })
    });

    removeTyping(typingId);

    if (!res.ok) {
      const err = await res.json();
      showToast(err.error || 'API error', 'error');
      state.isLoading = false;
      document.getElementById('sendBtn').disabled = false;
      return;
    }

    const data = await res.json();
    state.messages.push({ role: 'assistant', content: data.reply });
    appendMessage('ai', data.reply, data.dealReached, data.dealFailed);

    if (data.dealReached) {
      state.dealsWon++;
      document.getElementById('statDeals').textContent = state.dealsWon;
      showToast('🎉 Deal reached! Congratulations!', 'success');
    } else if (data.dealFailed) {
      showToast('❌ Negotiation broke down. Try again!', 'error');
    }

    if (data.progress) updateProgress(data.progress.pct, data.progress.stage);

  } catch (e) {
    removeTyping(typingId);
    showToast('Connection error. Is the server running?', 'error');
  }

  state.isLoading = false;
  document.getElementById('sendBtn').disabled = false;
}

// rest omitted for brevity
