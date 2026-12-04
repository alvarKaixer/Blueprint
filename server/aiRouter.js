/**
 * Blueprint AI Router (Spec Sections 5 & 7)
 *
 * Provider order:
 *   1. Gemini (free tier, supports text + photo/PDF)
 *   2. Groq (free tier, ~300ms fast text fallback)
 *   3. OpenRouter (:free models only, text fallback)
 *
 * Cooldowns are stored in the database table `provider_state` so they survive
 * across stateless serverless invocations or server restarts.
 * Never logs note contents or transcripts — logs only provider names and status codes.
 */

import { getProviderState, getAllProviderStates, setProviderCooldown } from './db.js';

const REQUEST_TIMEOUT_MS = 28_000;

function getGeminiConfig() {
  return {
    apiKey: process.env.GEMINI_API_KEY?.trim() || '',
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash',
  };
}

function getGroqConfig() {
  return {
    apiKey: process.env.GROQ_API_KEY?.trim() || '',
    model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
  };
}

function getOpenRouterConfig() {
  const model = process.env.OPENROUTER_MODEL?.trim() || '';
  const isValidFree = model.endsWith(':free') || model === 'openrouter/free';
  return {
    apiKey: process.env.OPENROUTER_API_KEY?.trim() || '',
    // Spec Section 5: OpenRouter must ONLY use free models (ending in :free or openrouter/free), read from env vars.
    model: isValidFree ? model : '',
  };
}

export function hasLiveProviders() {
  const g = getGeminiConfig();
  const gr = getGroqConfig();
  const o = getOpenRouterConfig();
  return Boolean(g.apiKey || gr.apiKey || (o.apiKey && o.model));
}

export function isGeminiConfigured() {
  return Boolean(getGeminiConfig().apiKey);
}

async function isBlocked(providerName) {
  const state = await getProviderState(providerName);
  if (!state?.blocked_until) return false;
  return new Date(state.blocked_until).getTime() > Date.now();
}

function cooldownFor(err) {
  // Keep cooldowns short so transient RPM spikes or slow upstream free models recover quickly.
  if (err?.status === 429) {
    return 45 * 1000; // 45 seconds (RPM limits reset every minute)
  }
  return 20 * 1000; // 20 seconds for transient 5xx / timeout
}

async function blockProvider(providerName, durationMs) {
  const until = new Date(Date.now() + durationMs).toISOString();
  await setProviderCooldown(providerName, until);
  console.warn(`[ai-router] ${providerName} placed on cooldown until ${until}`);
}

export async function clearProviderCooldown(providerName) {
  await setProviderCooldown(providerName, null);
}

/**
 * Call Google Gemini REST API directly using fetch (no heavy SDK needed).
 */
async function callGemini(messages, opts = {}) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY not configured');
    err.status = 503;
    err.unconfigured = true;
    throw err;
  }

  const systemMessages = messages.filter((m) => m.role === 'system');
  const chatMessages = messages.filter((m) => m.role !== 'system');

  const contents = chatMessages.map((m, idx) => {
    const parts = [];
    if (m.content) parts.push({ text: m.content });
    // Attach inline media (image/PDF) to the last user turn if provided
    if (opts.media && idx === chatMessages.length - 1 && m.role === 'user') {
      parts.push({
        inline_data: {
          mime_type: opts.media.mimeType,
          data: opts.media.base64,
        },
      });
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  const payload = {
    contents,
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
    ],
    generationConfig: {
      temperature: opts.temperature ?? 0.6,
      // For fast Feynman voice turns, disable thinking overhead so Gemini replies in ~0.7s!
      ...(opts.fast
        ? {
            maxOutputTokens: opts.maxOutputTokens || 180,
            thinkingConfig: { thinkingBudget: 0 },
          }
        : opts.maxOutputTokens
        ? { maxOutputTokens: Math.max(opts.maxOutputTokens, 1024) }
        : {}),
      ...(opts.expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

  if (systemMessages.length > 0) {
    payload.systemInstruction = {
      parts: [{ text: systemMessages.map((m) => m.content).join('\n\n') }],
    };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`Gemini error (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  // Exclude internal thinking parts (Gemini 3.x / 4.x thinking models)
  const visibleParts = parts.filter((p) => !p.thought && typeof p.text === 'string');
  const text = (visibleParts.length ? visibleParts : parts)
    .map((p) => p.text || '')
    .join('')
    .trim();
  if (!text) {
    const err = new Error('Gemini returned empty response');
    err.status = 502;
    throw err;
  }

  return { text, provider: 'gemini', model };
}

/**
 * Call OpenRouter free models API.
 * Strictly requires OPENROUTER_MODEL env var ending in :free.
 */
async function callOpenRouter(messages, opts = {}) {
  const { apiKey, model } = getOpenRouterConfig();
  if (!apiKey || !model) {
    const err = new Error('OPENROUTER_API_KEY or valid :free OPENROUTER_MODEL not configured');
    err.status = 503;
    err.unconfigured = true;
    throw err;
  }

  const payload = {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: opts.temperature ?? 0.6,
    // Give free reasoning models headroom so message.content is never empty
    ...(opts.maxOutputTokens ? { max_tokens: Math.max(opts.maxOutputTokens, 1024) } : {}),
  };

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://blueprint-study.local',
      'X-Title': 'Blueprint Study Companion',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`OpenRouter error (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const rawText = data?.choices?.[0]?.message?.content?.trim() || '';
  // Strip <think>...</think> blocks if a free reasoning model emits them
  const text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!text) {
    const err = new Error('OpenRouter returned empty response');
    err.status = 502;
    throw err;
  }

  return { text, provider: 'openrouter', model };
}

/**
 * Call Groq free tier API (OpenAI-compatible, super fast ~300ms).
 * Automatically uses strict JSON mode when expectJson is set and falls back
 * across high-quality Groq models (llama-3.3-70b-versatile -> llama-3.1-8b-instant -> configured)
 * so large PDF/PPTX study generations never fail on 8000 TPM limits or broken JSON.
 */
async function callGroq(messages, opts = {}) {
  const { apiKey, model } = getGroqConfig();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY not configured');
    err.status = 503;
    err.unconfigured = true;
    throw err;
  }

  // Try available high-capability Groq models in order (from the account's live model list)
  const candidateModels = opts.expectJson
    ? Array.from(new Set(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', model, 'openai/gpt-oss-20b'].filter(Boolean)))
    : Array.from(new Set([model, 'openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'].filter(Boolean)));

  let lastErr = null;
  for (const mName of candidateModels) {
    const payload = {
      model: mName,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: opts.temperature ?? 0.6,
      ...(opts.maxOutputTokens ? { max_tokens: Math.max(opts.maxOutputTokens, 1024) } : {}),
      ...(opts.expectJson ? { response_format: { type: 'json_object' } } : {}),
    };

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        const err = new Error(`Groq (${mName}) error (${res.status}): ${bodyText.slice(0, 200)}`);
        err.status = res.status;
        lastErr = err;
        // Try next Groq model on TPM/rate limit, missing model, bad request, or 5xx
        if (res.status === 413 || res.status === 429 || res.status === 404 || res.status === 400 || res.status >= 500) {
          continue;
        }
        throw err;
      }

      const data = await res.json();
      const rawText = data?.choices?.[0]?.message?.content?.trim() || '';
      const text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (!text) {
        lastErr = Object.assign(new Error(`Groq (${mName}) returned empty response`), { status: 502 });
        continue;
      }

      return { text, provider: 'groq', model: mName };
    } catch (err) {
      lastErr = err;
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') continue;
      if (err?.status === 413 || err?.status === 429 || err?.status === 404 || err?.status === 400 || err?.status >= 500) continue;
      throw err;
    }
  }

  throw lastErr || Object.assign(new Error('Groq failed across all models'), { status: 503 });
}

const providers = [
  { name: 'gemini', call: callGemini },
  { name: 'groq', call: callGroq },
  { name: 'openrouter', call: callOpenRouter },
];

/**
 * Main AI router function matching Section 5 pseudocode.
 */
export async function ask(messages, opts = {}) {
  const preferredOrder = opts.forceProvider
    ? providers.filter((p) => p.name === opts.forceProvider)
    : providers;

  const skippedOnCooldown = [];

  for (const p of preferredOrder) {
    if (!opts.ignoreCooldown && (await isBlocked(p.name))) {
      console.log(`[ai-router] skipping ${p.name} (on cooldown)`);
      skippedOnCooldown.push(p);
      continue;
    }
    if (opts.needsImage && p.name !== 'gemini') {
      continue;
    }

    // Optional test hook to simulate Gemini failure and confirm OpenRouter fallback
    if (opts.simulateGeminiFail && p.name === 'gemini') {
      const simErr = new Error('Simulated Gemini 429 rate limit');
      simErr.status = 429;
      await blockProvider(p.name, 30_000);
      continue;
    }

    try {
      const result = await p.call(messages, opts);
      // Spec Section 5 & 9: Log ONLY which provider answered (never note contents or transcripts)
      console.log(`[ai-router] answered by: ${result.provider}`);
      return { ...result, offline: false };
    } catch (err) {
      if (err.unconfigured) {
        continue;
      }
      if (
        err.status === 413 ||
        err.status === 429 ||
        err.status >= 500 ||
        err.name === 'TimeoutError' ||
        err.name === 'AbortError'
      ) {
        await blockProvider(p.name, cooldownFor(err));
        continue;
      }
      throw err; // Real bug / invalid request: surface it
    }
  }

  // Last-resort check: if every provider was skipped on cooldown (not freshly failed this call),
  // probe the first skipped provider once so a stale cooldown never blocks an active study session.
  if (!opts.simulateGeminiFail && skippedOnCooldown.length === preferredOrder.length && skippedOnCooldown.length > 0) {
    const candidate = skippedOnCooldown[0];
    if (!opts.needsImage || candidate.name === 'gemini') {
      try {
        const result = await candidate.call(messages, opts);
        await clearProviderCooldown(candidate.name);
        console.log(`[ai-router] recovered & answered by: ${result.provider}`);
        return { ...result, offline: false };
      } catch (err) {
        if (err.status === 429 || err.status >= 500 || err.name === 'TimeoutError' || err.name === 'AbortError') {
          await blockProvider(candidate.name, cooldownFor(err));
        }
      }
    }
  }

  if (opts.needsImage) {
    return {
      text: "Gemini is taking a quick breather right now, so photo and PDF uploads are paused. Try again in a couple minutes, or paste your notes as text!",
      offline: true,
      provider: 'none',
    };
  }

  return {
    text: "I'm out of study juice for now. Try again in a bit!",
    offline: true,
    provider: 'none',
  };
}

/**
 * Strip markdown code fences and parse JSON safely (Spec Section 7).
 */
export function parseModelJson(rawText) {
  let cleaned = String(rawText || '').trim();
  // Strip ```json ... ``` or ``` ... ```
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  // If extra text wrapped the JSON object, extract outermost {...}
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

/**
 * Ask for structured JSON with validation and 1 automatic retry if parsing fails (Section 7).
 */
export async function askJSON(messages, opts = {}, validate = () => true) {
  let attemptMessages = [...messages];

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await ask(attemptMessages, { ...opts, expectJson: true });
    if (res.offline) {
      return { offline: true, text: res.text, provider: res.provider, data: null };
    }

    try {
      const parsed = parseModelJson(res.text);
      if (validate(parsed)) {
        return { offline: false, provider: res.provider, data: parsed };
      }
      throw new Error('JSON schema validation failed');
    } catch (err) {
      console.warn(`[ai-router] JSON parse/validation failed on attempt ${attempt + 1} (${res.provider})`);
      if (attempt === 0) {
        attemptMessages = [
          ...messages,
          { role: 'assistant', content: res.text },
          {
            role: 'user',
            content: 'That response was not valid JSON matching the requested schema. Return ONLY raw valid JSON with no markdown or extra text.',
          },
        ];
      } else {
        throw err;
      }
    }
  }

  throw new Error('Failed to obtain valid JSON from AI provider');
}

export async function getRouterStatus() {
  const states = await getAllProviderStates();
  const stateMap = Object.fromEntries(states.map((s) => [s.provider, s.blocked_until]));
  const gemini = getGeminiConfig();
  const groq = getGroqConfig();
  const openrouter = getOpenRouterConfig();

  return {
    mode: hasLiveProviders() ? 'live' : 'demo',
    providers: [
      {
        name: 'gemini',
        configured: Boolean(gemini.apiKey),
        model: gemini.model,
        blocked_until: stateMap.gemini || null,
        active_cooldown: Boolean(stateMap.gemini && new Date(stateMap.gemini).getTime() > Date.now()),
        supports_media: true,
      },
      {
        name: 'groq',
        configured: Boolean(groq.apiKey),
        model: groq.model,
        blocked_until: stateMap.groq || null,
        active_cooldown: Boolean(stateMap.groq && new Date(stateMap.groq).getTime() > Date.now()),
        supports_media: false,
      },
      {
        name: 'openrouter',
        configured: Boolean(openrouter.apiKey && openrouter.model),
        model: openrouter.model || '(set OPENROUTER_MODEL ending in :free)',
        blocked_until: stateMap.openrouter || null,
        active_cooldown: Boolean(stateMap.openrouter && new Date(stateMap.openrouter).getTime() > Date.now()),
        supports_media: false,
      },
    ],
  };
}
