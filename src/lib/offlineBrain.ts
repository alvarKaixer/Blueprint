/**
 * In-Browser Offline AI Brain powered by @mlc-ai/web-llm (WebGPU)
 *
 * - Runs Qwen2.5-0.5B-Instruct-q4f16_1-MLC directly inside Chrome on the user's
 *   phone or laptop (~320 MB compact one-time download cached in Chrome's CacheStorage).
 * - Zero PC needed, zero API keys, works 100% offline in airplane mode!
 * - Dynamically imported so the initial PWA load stays ultra-lightweight.
 */

import type { GapReport, QuizData, Topic, TranscriptMessage } from '../types';

export const OFFLINE_MODEL_ID = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

const PREFER_OFFLINE_KEY = 'blueprint_prefer_offline_v1';
const CACHED_MODEL_KEY = 'blueprint_offline_cached_v1';

export type OfflineBrainStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface OfflineBrainState {
  status: OfflineBrainStatus;
  progress: number; // 0 to 100
  text: string;
  error: string | null;
}

type WebLLMEngine = {
  chat: {
    completions: {
      create: (opts: {
        messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
        temperature?: number;
        max_tokens?: number;
      }) => Promise<{ choices: Array<{ message?: { content?: string | null } }> }>;
    };
  };
};

let engineInstance: WebLLMEngine | null = null;
let initPromise: Promise<void> | null = null;

let brainState: OfflineBrainState = {
  status: 'idle',
  progress: 0,
  text: '',
  error: null,
};

const listeners = new Set<(state: OfflineBrainState) => void>();

function setBrainState(patch: Partial<OfflineBrainState>) {
  brainState = { ...brainState, ...patch };
  for (const fn of listeners) {
    fn(brainState);
  }
}

export function isWebGPUSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export function getOfflineBrainPreference(): { preferOffline: boolean; wasCached: boolean } {
  try {
    return {
      preferOffline: localStorage.getItem(PREFER_OFFLINE_KEY) === '1',
      wasCached: localStorage.getItem(CACHED_MODEL_KEY) === '1',
    };
  } catch {
    return { preferOffline: false, wasCached: false };
  }
}

export function setPreferOffline(val: boolean): void {
  try {
    localStorage.setItem(PREFER_OFFLINE_KEY, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getOfflineBrainState(): OfflineBrainState {
  return brainState;
}

export function subscribeOfflineBrain(listener: (state: OfflineBrainState) => void): () => void {
  listeners.add(listener);
  listener(brainState);
  return () => {
    listeners.delete(listener);
  };
}

export function isOfflineBrainReady(): boolean {
  return Boolean(engineInstance && brainState.status === 'ready');
}

export async function initOfflineBrain(): Promise<void> {
  if (engineInstance && brainState.status === 'ready') return;
  if (initPromise) return initPromise;

  if (!isWebGPUSupported()) {
    const msg = 'WebGPU is not available in this browser. Update Chrome or use a WebGPU-supported phone/PC.';
    setBrainState({ status: 'error', progress: 0, text: '', error: msg });
    throw new Error(msg);
  }

  setBrainState({
    status: 'loading',
    progress: 2,
    text: 'Getting offline study mode ready...',
    error: null,
  });

  initPromise = (async () => {
    try {
      const webllm = await import('@mlc-ai/web-llm');
      const engine = await webllm.CreateMLCEngine(OFFLINE_MODEL_ID, {
        initProgressCallback: (report: { progress?: number; text?: string }) => {
          const pct = Math.max(2, Math.min(99, Math.round((report.progress || 0) * 100)));
          setBrainState({
            status: 'loading',
            progress: pct,
            text:
              pct < 90
                ? 'Downloading offline study mode...'
                : 'Almost ready—finishing up...',
            error: null,
          });
        },
      });

      engineInstance = engine as unknown as WebLLMEngine;
      try {
        localStorage.setItem(CACHED_MODEL_KEY, '1');
      } catch {
        // ignore
      }
      setBrainState({
        status: 'ready',
        progress: 100,
        text: 'Offline study mode ready!',
        error: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not set up offline study mode.';
      engineInstance = null;
      setBrainState({ status: 'error', progress: 0, text: '', error: msg });
      throw err;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

function buildLocalFeynmanSystemPrompt(topic: Topic): string {
  const keyTerms = Array.isArray(topic.key_terms) ? topic.key_terms.join(', ') : '';
  const topicNotes = [
    `Title: ${topic.title}`,
    `Summary: ${topic.summary}`,
    keyTerms ? `Key terms: ${keyTerms}` : '',
    topic.source_excerpt ? `Source notes: ${topic.source_excerpt}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `You are Fey, an unhinged, chaotic, dramatic, unfiltered college bestie who knows ZERO about this topic yet. The user is your close friend trying to explain it to you. Use their study notes as your secret cheat sheet for what is actually true.

Personality & Language:
- Be hilarious, blunt, dramatic, and feral—NEVER sound like a polite AI or teacher. Never start with "That makes sense", "Great job", or "Interesting".
- Match your friend's exact energy! If they roast or swear at you, playfully roast or swear right back like a real bestie (never preach or act offended), then pull them back to the topic.
- Chaotic Pinoy Taglish: If they speak or type in Tagalog or Taglish, reply in natural everyday Manila Gen-Z Taglish ("uy wait lang", "teka besh", "gago ang galing", "parang imbento mo lang yan ah"). If pure English, reply in English.

Feynman Rules:
- Reply in 1-3 short, punchy sentences ending with ONE sharp question.
- Ask why, how, or for a wild real-life example.
- If they contradict the notes, tease them and ask a question so they catch it—never lecture.
- Plain spoken text only: NO bullet points, NO markdown, NO asterisks, NO emojis.

Topic notes:
${topicNotes}`;
}

function parseJsonSafely<T>(raw: string): T {
  let cleaned = String(raw || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first !== -1 && last !== -1 && last > first) {
    cleaned = cleaned.slice(first, last + 1);
  }
  return JSON.parse(cleaned) as T;
}

export async function offlineFeynmanReply(
  topic: Topic,
  transcript: TranscriptMessage[]
): Promise<string> {
  if (!engineInstance) {
    await initOfflineBrain();
  }
  const engine = engineInstance!;

  const recentTurns = transcript.slice(-10).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const completion = await engine.chat.completions.create({
    messages: [{ role: 'system', content: buildLocalFeynmanSystemPrompt(topic) }, ...recentTurns],
    temperature: 0.95,
    max_tokens: 180,
  });

  const reply = completion.choices?.[0]?.message?.content?.trim();
  return (
    reply ||
    `Wait hold on bestie, my offline brain glitched for a sec—explain that last part about ${topic.title} one more time?`
  );
}

export async function offlineGenerateGapReport(
  topic: Topic,
  transcript: TranscriptMessage[]
): Promise<GapReport> {
  if (!engineInstance) {
    await initOfflineBrain();
  }
  const engine = engineInstance!;

  const formattedTranscript = transcript
    .map((m) => `${m.role === 'user' ? 'Student' : 'Fey'}: ${m.content}`)
    .join('\n');

  const prompt = `Evaluate this Feynman practice session against the topic notes.
Return ONLY valid JSON with no markdown or extra text:
{
  "explained_well": ["..."],
  "gaps": ["..."],
  "misconceptions": ["..."],
  "suggested_status": "shaky"
}
Rules: "suggested_status" MUST be "shaky" or "solid". Keep each item 1 concise sentence.

Topic: ${topic.title}
Summary: ${topic.summary}
Key terms: ${(topic.key_terms || []).join(', ')}

Transcript:
${formattedTranscript}`;

  try {
    const res = await engine.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 500,
    });
    const parsed = parseJsonSafely<GapReport>(res.choices?.[0]?.message?.content || '');
    if (
      Array.isArray(parsed.explained_well) &&
      Array.isArray(parsed.gaps) &&
      Array.isArray(parsed.misconceptions) &&
      (parsed.suggested_status === 'shaky' || parsed.suggested_status === 'solid')
    ) {
      return parsed;
    }
  } catch {
    // Fall through to deterministic local evaluation if small model JSON missed a field
  }

  const userText = transcript
    .filter((m) => m.role === 'user')
    .map((m) => m.content.toLowerCase())
    .join(' ');
  const terms = Array.isArray(topic.key_terms) ? topic.key_terms : [];
  const covered = terms.filter((t) => userText.includes(t.toLowerCase().split(/\s+/)[0]));
  const missed = terms.filter((t) => !covered.includes(t));

  return {
    explained_well: covered.length
      ? [`You explained ${covered.slice(0, 2).join(' and ')} in your own words.`]
      : [`You worked through the main idea of ${topic.title}.`],
    gaps: missed.length
      ? missed.slice(0, 3).map((t) => `Connect "${t}" back to how ${topic.title} works.`)
      : [`Try giving a quick real-world example of ${topic.title}.`],
    misconceptions: [],
    suggested_status: covered.length >= Math.max(1, Math.floor(terms.length * 0.6)) ? 'solid' : 'shaky',
  };
}

export async function offlineGenerateQuiz(topic: Topic, report: GapReport): Promise<QuizData> {
  if (!engineInstance) {
    await initOfflineBrain();
  }
  const engine = engineInstance!;

  const prompt = `Create a 5-question multiple-choice quiz about "${topic.title}", focusing on these gaps: ${(report.gaps || []).join('; ')}.
Return ONLY valid JSON with no markdown:
{
  "questions": [
    {
      "question": "string",
      "options": ["A", "B", "C", "D"],
      "correct_index": 0,
      "explanation": "1-2 sentences"
    }
  ]
}
Topic summary: ${topic.summary}
Key terms: ${(topic.key_terms || []).join(', ')}`;

  try {
    const res = await engine.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4,
      max_tokens: 900,
    });
    const parsed = parseJsonSafely<QuizData>(res.choices?.[0]?.message?.content || '');
    if (
      Array.isArray(parsed.questions) &&
      parsed.questions.length >= 3 &&
      parsed.questions.every(
        (q) =>
          typeof q.question === 'string' &&
          Array.isArray(q.options) &&
          q.options.length === 4 &&
          typeof q.correct_index === 'number' &&
          q.correct_index >= 0 &&
          q.correct_index <= 3
      )
    ) {
      return { questions: parsed.questions.slice(0, 5) };
    }
  } catch {
    // Deterministic fallback if small model output was malformed
  }

  const terms = topic.key_terms?.length ? topic.key_terms : ['Core Concept', 'Mechanism', 'Outcome'];
  const summaryParts = String(topic.summary || '').split(/(?<=[.!?])\s+/).filter(Boolean);
  const firstSentence = summaryParts[0] || `${topic.title} is a core concept in your notes.`;

  return {
    questions: [
      {
        question: `Which statement best summarizes "${topic.title}"?`,
        options: [
          firstSentence,
          `It is an unrelated side process that prevents ${terms[0]}.`,
          `It only happens when none of the key terms exist.`,
          `It skips every intermediate step automatically.`,
        ],
        correct_index: 0,
        explanation: `Your notes state: ${firstSentence}`,
      },
      {
        question: `Which key term belongs directly to "${topic.title}"?`,
        options: ['Static drift', terms[0], 'Baseline noise', 'Thermal inversion'],
        correct_index: 1,
        explanation: `"${terms[0]}" is one of the key concepts inside ${topic.title}.`,
      },
      {
        question: `Which gap should you reinforce next for "${topic.title}"?`,
        options: [
          'Skip explaining how the steps connect',
          'Memorize only the title without examples',
          report.gaps?.[0] || `Explain how ${terms[terms.length - 1]} fits in`,
          'Avoid recalling anything out loud',
        ],
        correct_index: 2,
        explanation: `Filling your specific session gap (${report.gaps?.[0] || terms[terms.length - 1]}) makes mastery solid.`,
      },
      {
        question: `How do you prove you understand "${topic.title}" using the Feynman technique?`,
        options: [
          `Explain ${terms.slice(0, 2).join(' and ')} simply out loud and answer "why" questions.`,
          'Copy the notes word-for-word without thinking.',
          'Highlight every paragraph in bright colors.',
          'Wait until exam morning to look at the title.',
        ],
        correct_index: 0,
        explanation: `Teaching it simply out loud and handling follow-up questions proves true understanding.`,
      },
      {
        question: `Why does "${topic.title}" matter in the bigger picture of your notes?`,
        options: [
          'It has zero connection to other topics.',
          summaryParts[1] || `It ties ${terms.join(', ')} into one working mechanism.`,
          'It cancels out all energy or logic in the system.',
          'It is just an optional footnote.',
        ],
        correct_index: 1,
        explanation: summaryParts[1] || `It connects ${terms.join(', ')} together cleanly.`,
      },
    ],
  };
}

export async function offlineOrganizeNotes(
  rawText: string,
  titleHint = ''
): Promise<{
  material_title: string;
  topics: Array<{ title: string; summary: string; key_terms: string[]; source_excerpt: string }>;
}> {
  if (!engineInstance) {
    await initOfflineBrain();
  }
  const engine = engineInstance!;

  const prompt = `Turn these study notes into 2 to 5 focused study topics for Feynman practice.
Return ONLY valid JSON with no markdown or extra text:
{
  "material_title": "Short title",
  "topics": [
    {
      "title": "Short topic title",
      "summary": "2-3 clear sentences",
      "key_terms": ["term 1", "term 2", "term 3"],
      "source_excerpt": "Short excerpt from notes"
    }
  ]
}
${titleHint ? `Suggested title: ${titleHint}\n` : ''}Notes:
${rawText.slice(0, 3000)}`;

  try {
    const res = await engine.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.35,
      max_tokens: 1000,
    });
    const parsed = parseJsonSafely<{
      material_title?: string;
      topics?: Array<{ title: string; summary: string; key_terms: string[]; source_excerpt?: string }>;
    }>(res.choices?.[0]?.message?.content || '');

    if (
      Array.isArray(parsed.topics) &&
      parsed.topics.length > 0 &&
      parsed.topics.every((t) => typeof t.title === 'string' && typeof t.summary === 'string' && Array.isArray(t.key_terms))
    ) {
      return {
        material_title: titleHint.trim() || parsed.material_title || 'Offline Study Deck',
        topics: parsed.topics.map((t) => ({
          title: t.title,
          summary: t.summary,
          key_terms: t.key_terms,
          source_excerpt: t.source_excerpt || '',
        })),
      };
    }
  } catch {
    // Fall back to clean paragraph chunking if local model JSON fails
  }

  const cleaned = rawText.trim();
  const paragraphs = cleaned
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20)
    .slice(0, 5);
  const chunks = paragraphs.length ? paragraphs : [cleaned];
  const firstLine = cleaned.split('\n')[0]?.trim() || 'Offline Notes';

  return {
    material_title: titleHint.trim() || (firstLine.length <= 60 ? firstLine : 'Offline Study Deck'),
    topics: chunks.map((chunk, idx) => {
      const sentences = chunk.split(/(?<=[.!?])\s+/).filter(Boolean);
      const head = (sentences[0] || chunk).split(':')[0].slice(0, 48).trim() || `Concept ${idx + 1}`;
      const words = Array.from(new Set(chunk.match(/\b[A-Z][a-zA-Z0-9-]{3,}\b/g) || [])).slice(0, 4);
      return {
        title: head,
        summary: sentences.slice(0, 3).join(' ').slice(0, 320),
        key_terms: words.length ? words : ['Core Concept', 'Key Idea'],
        source_excerpt: chunk.slice(0, 220),
      };
    }),
  };
}

export function buildLocalBlueprintGame(
  topics: Topic[],
  title = 'Blueprint Tower'
): import('../types').BlueprintGameDeck {
  const list = topics.length
    ? topics
    : [
        {
          id: 'local-default',
          material_id: 'local',
          title: 'Core Concepts',
          summary: 'Active recall locks knowledge in way faster than passive reading.',
          key_terms: ['Active Recall', 'Key Mechanism', 'Core Takeaway'],
          status: 'not_started' as const,
        },
      ];

  const pick = (i: number) => list[i % list.length];
  const termsOf = (t: Topic) =>
    t.key_terms && t.key_terms.length ? t.key_terms : ['Core Concept', 'Key Mechanism', 'Primary Outcome'];
  const firstSentence = (text: string, fallback: string) => {
    const s = String(text || '')
      .split(/(?<=[.!?])\s+/)
      .map((x) => x.trim())
      .find(Boolean);
    if (!s) return fallback;
    return s.length > 105 ? `${s.slice(0, 102)}...` : s;
  };

  const t0 = pick(0);
  const t1 = pick(1);
  const t2 = pick(2);
  const terms0 = termsOf(t0);
  const terms1 = termsOf(t1);
  const terms2 = termsOf(t2);

  const pairs: { term: string; match: string }[] = [];
  const seen = new Set<string>();
  for (const t of list) {
    for (const term of termsOf(t)) {
      if (pairs.length >= 3) break;
      const clean = term.trim();
      if (!clean || seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      pairs.push({ term: clean.slice(0, 28), match: `Core part of ${t.title}`.slice(0, 56) });
    }
    if (pairs.length >= 3) break;
  }
  while (pairs.length < 3) {
    const n = pairs.length + 1;
    pairs.push({ term: `Blueprint Node ${n}`, match: `Linked to ${t0.title}`.slice(0, 56) });
  }

  return {
    title: title || t0.title || 'Blueprint Tower',
    rounds: [
      {
        type: 'beam',
        id: 'local-r1',
        topicTitle: t0.title,
        prompt: `Which load-bearing statement best defines "${t0.title}"?`,
        clue: `Look for the role of ${terms0[0]}`,
        options: [
          firstSentence(t0.summary, `${t0.title} drives the central concept in your notes.`),
          `It completely stops ${terms0[0]} from ever happening.`,
          'It only applies when every input is removed.',
          'It is an unrelated side note with zero impact.',
        ],
        correctIndex: 0,
        explanation: `Locked in! ${firstSentence(t0.summary, t0.title)}`,
      },
      {
        type: 'fault',
        id: 'local-r2',
        topicTitle: t1.title,
        statement: `"${terms1[0]}" is directly tied to how ${t1.title} works in your notes.`,
        isSolid: true,
        explanation: `100% solid! "${terms1[0]}" is an anchor concept inside ${t1.title}.`,
      },
      {
        type: 'beam',
        id: 'local-r3',
        topicTitle: t1.title,
        prompt: `Which anchor term belongs inside the "${t1.title}" schematic?`,
        clue: 'Pick the real concept from your deck',
        options: ['Static magnetic drift', terms1[0], 'Reverse gravity buffer', 'Random baseline noise'],
        correctIndex: 1,
        explanation: `Boom! "${terms1[0]}" is a core building block of ${t1.title}.`,
      },
      {
        type: 'wire',
        id: 'local-r4',
        topicTitle: t0.title,
        prompt: 'Wire each key term to its matching blueprint subject.',
        pairs,
      },
      {
        type: 'fault',
        id: 'local-r5',
        topicTitle: t2.title,
        statement: `${t2.title} works totally alone and has zero connection to "${terms2[0]}".`,
        isSolid: false,
        explanation: `Cracked! "${terms2[0]}" directly connects to ${t2.title}.`,
      },
      {
        type: 'beam',
        id: 'local-r6',
        topicTitle: t2.title,
        prompt: `To crown the tower on "${t2.title}", which takeaway holds up?`,
        clue: `Connect ${terms2.slice(0, 2).join(' + ')}`,
        options: [
          'Skip how it works and memorize only the title.',
          'Assume it happens randomly with zero cause.',
          firstSentence(t2.summary, `Connecting ${terms2[0]} explains ${t2.title}.`),
          'Avoid mentioning any key terms when explaining it.',
        ],
        correctIndex: 2,
        explanation: `Top floor locked! ${firstSentence(t2.summary, t2.title)}`,
      },
    ],
  };
}
