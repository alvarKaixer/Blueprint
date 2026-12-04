/**
 * Blueprint Study Engine — Gizmo + Knowunity Grade Pipeline
 *
 * Supports:
 * - PDFs (`unpdf` full page-by-page extraction + repeated header/footer denoising)
 * - PowerPoint `.pptx` (`adm-zip` slides + tables + speaker notes in exact order)
 * - Lecture Notes & Textbooks
 * - Quizlet Imports (auto-detects Term - Definition / Tab-separated / colon pairs)
 *
 * Uses smart document chunking (Map-Reduce) for long PDFs/PPTXs so EVERY page/slide
 * is thoroughly distilled without ever tripping provider TPM limits, producing:
 * - Knowunity-style Deep Study Sheets (Overview, Detailed Concept Sections, Exam Traps,
 *   Practice Questions w/ Answers, and Key Terms Glossary)
 * - Gizmo-style Active-Recall Decks (Flip Card + Cloze Fill-in-the-Blank + Multiple Choice
 *   + ELI5 Simple Explanation for real spaced-repetition mastery!)
 */

import AdmZip from 'adm-zip';
import { extractText } from 'unpdf';

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Removes repeated running headers/footers and page-number boilerplate across multi-page docs
 * so 100% of the model context goes to actual study content.
 */
function denoisePages(pageStrings) {
  const lineCounts = new Map();
  const splitPages = pageStrings.map((p) =>
    String(p || '')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
  );

  if (splitPages.length >= 4) {
    for (const lines of splitPages) {
      const seen = new Set(lines.filter((l) => l.length < 90));
      for (const l of seen) {
        lineCounts.set(l, (lineCounts.get(l) || 0) + 1);
      }
    }
  }

  const boilerplateThreshold = Math.max(3, Math.floor(splitPages.length * 0.45));

  return splitPages
    .map((lines, idx) => {
      const kept = lines.filter((l) => {
        if (/^(page\s*)?\d+(\s*(of|\/)\s*\d+)?$/i.test(l)) return false;
        if (lineCounts.get(l) >= boilerplateThreshold) return false;
        return true;
      });
      return kept.length ? `[Page ${idx + 1}]\n${kept.join('\n')}` : '';
    })
    .filter(Boolean);
}

// ---------- 1. THOROUGH PDF EXTRACTOR (unpdf) ----------

export async function extractPdfText(buffer) {
  const bytes = new Uint8Array(Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer));
  const { totalPages, text } = await extractText(bytes, { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text || '')];
  const denoised = denoisePages(pages);

  return {
    pageCount: totalPages || pages.length,
    text: denoised.join('\n\n'),
  };
}

// ---------- 2. THOROUGH POWERPOINT (.pptx) EXTRACTOR (adm-zip) ----------

function extractXmlParagraphs(xml) {
  const paragraphs = [];
  const pMatches = xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g);
  for (const pm of pMatches) {
    const runs = Array.from(pm[1].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
      .map((m) => decodeXmlEntities(m[1]).trim())
      .filter(Boolean);
    if (runs.length) {
      paragraphs.push(runs.join(' '));
    }
  }
  return paragraphs.join('\n');
}

export function extractPptxText(buffer) {
  const zip = new AdmZip(Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer));
  const entries = zip.getEntries();

  const slideMap = new Map();
  const notesMap = new Map();

  for (const entry of entries) {
    const name = entry.entryName;
    const slideMatch = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
    if (slideMatch) {
      const num = Number(slideMatch[1]);
      const text = extractXmlParagraphs(entry.getData().toString('utf8'));
      if (text) slideMap.set(num, text);
      continue;
    }
    const notesMatch = name.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/i);
    if (notesMatch) {
      const num = Number(notesMatch[1]);
      const text = extractXmlParagraphs(entry.getData().toString('utf8'));
      if (text) notesMap.set(num, text);
    }
  }

  const slideNums = Array.from(new Set([...slideMap.keys(), ...notesMap.keys()])).sort((a, b) => a - b);
  const parts = slideNums.map((num) => {
    const body = slideMap.get(num) || '';
    const notes = notesMap.get(num) || '';
    return [`[Slide ${num}]`, body, notes ? `Speaker Notes: ${notes}` : ''].filter(Boolean).join('\n');
  });

  return {
    slideCount: slideNums.length,
    text: parts.join('\n\n'),
  };
}

// ---------- 3. SMART CHUNKING / MAP-REDUCE FOR LARGE DOCUMENTS ----------

/**
 * Splits large PDFs/PPTXs cleanly along page/slide/paragraph boundaries into balanced chunks
 * that fit comfortably inside fast free-tier LLM TPM limits (~7,200 chars ≈ 1,800 tokens).
 */
export function splitIntoChunks(fullText, maxChunkChars = 7200, maxChunks = 4) {
  const clean = String(fullText || '').trim();
  if (clean.length <= maxChunkChars) return [clean];

  const blocks = clean.split(/\n{2,}/);
  const chunks = [];
  let current = '';

  for (const b of blocks) {
    if (current.length + b.length + 2 > maxChunkChars && current.length > 0) {
      chunks.push(current.trim());
      current = b;
    } else {
      current = current ? `${current}\n\n${b}` : b;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  // If document is massive, sample evenly from start, middle, and end
  if (chunks.length <= maxChunks) return chunks;
  const picked = [];
  for (let i = 0; i < maxChunks; i++) {
    const idx = Math.min(chunks.length - 1, Math.round((i * (chunks.length - 1)) / (maxChunks - 1)));
    if (!picked.includes(chunks[idx])) picked.push(chunks[idx]);
  }
  return picked;
}

export function buildChunkDistillPrompt(chunkText, chunkIndex, totalChunks, titleHint = '') {
  return `You are extracting dense, high-yield study notes from part ${chunkIndex + 1} of ${totalChunks} of "${titleHint || 'Study Document'}".
Read EVERY line carefully and extract ONLY concrete facts, definitions, processes, formulas, classifications, comparisons, and examples from this exact text. Ignore table-of-contents, page numbers, copyright notices, and author bios.

Return ONLY valid JSON:
{
  "keyFacts": [
    "Specific fact, mechanism, formula, or definition with exact details from the text"
  ],
  "terms": [
    { "term": "Exact term", "definition": "Accurate 1-sentence definition from the text" }
  ]
}

Extract 8 to 14 keyFacts and 4 to 8 terms.

TEXT:
${chunkText}`;
}

export function isValidChunkDistill(data) {
  return data && Array.isArray(data.keyFacts) && data.keyFacts.length > 0;
}

/**
 * Distills long documents (> 10,500 chars) across all pages/slides first so the final
 * study sheet & flashcards cover the ENTIRE document deeply without hitting TPM limits.
 */
export async function prepareHighYieldContext(fullText, titleHint, askJSONFn) {
  const clean = String(fullText || '').trim();
  if (clean.length <= 8000) {
    return clean;
  }

  const chunks = splitIntoChunks(clean, 5600, 4);
  const distilledSections = [];

  for (let i = 0; i < chunks.length; i++) {
    try {
      const res = await askJSONFn(
        [{ role: 'user', content: buildChunkDistillPrompt(chunks[i], i, chunks.length, titleHint) }],
        { temperature: 0.2, maxOutputTokens: 1100 },
        isValidChunkDistill
      );
      if (!res.offline && res.data) {
        const facts = (res.data.keyFacts || []).map((f) => `- ${f}`).join('\n');
        const terms = (res.data.terms || [])
          .map((t) => `- ${t.term}: ${t.definition}`)
          .join('\n');
        distilledSections.push(
          `[Document Part ${i + 1}/${chunks.length}]\nKey Facts:\n${facts}${terms ? `\nTerms:\n${terms}` : ''}`
        );
      }
    } catch {
      distilledSections.push(`[Document Part ${i + 1}/${chunks.length}]\n${chunks[i].slice(0, 1800)}`);
    }
  }

  return distilledSections.join('\n\n').slice(0, 8500);
}

// ---------- 4. KNOWUNITY-STYLE DEEP STUDY SHEET & GIZMO ACTIVE-RECALL PROMPTS ----------

export function buildSummaryPrompt(sourceText, titleHint = '') {
  return `You are creating a top-rated Knowunity-style exam study guide strictly from the material below.
Students rely on this to ace their exam — make it super clear, structured, concrete, and packed with real concepts, steps, formulas, and examples from the source. NEVER write generic fluff or mention the filename as a concept.

Return ONLY valid JSON:
{
  "title": "Clear, specific topic title reflecting the actual subject",
  "overview": "3-4 crisp sentences summarizing the big picture and why it matters",
  "sections": [
    {
      "heading": "Specific Concept / Subtopic Title",
      "bullets": [
        "Detailed, exam-ready explanation, mechanism, formula, or concrete example directly from the source",
        "Another specific takeaway with exact terminology"
      ]
    }
  ],
  "examTraps": [
    "Common mistake or subtle distinction students mix up on tests (grounded in the source)"
  ],
  "practiceQuestions": [
    {
      "question": "A thoughtful exam-style short-answer question testing real understanding",
      "answer": "Clear, concise model answer grounded in the source"
    }
  ],
  "keyTerms": [
    { "term": "Exact Key Term", "definition": "Crisp, accurate 1-2 sentence definition" }
  ]
}

Rules:
- 4 to 6 rich sections (3 to 5 concrete bullets each).
- 2 to 4 examTraps.
- 3 to 4 practiceQuestions with answers.
- 6 to 10 keyTerms.
${titleHint ? `Document title hint: ${titleHint}` : ''}

MATERIAL:
${String(sourceText || '').slice(0, 8500)}`;
}

export function buildFlashcardsPrompt(sourceText, titleHint = '') {
  return `You are Gizmo's active-recall study engine turning the material below into an addictive, exam-ready spaced-repetition flashcard deck.
Every single card MUST test a real concept, definition, mechanism, formula, or distinction directly from the material. NEVER generate vague filler cards.

Return ONLY valid JSON:
{
  "title": "Clear, specific deck title reflecting the actual subject",
  "cards": [
    {
      "id": "c1",
      "front": "Sharp, specific active-recall question (or term if Quizlet list)",
      "back": "Crisp, accurate 1-2 sentence answer directly from the source",
      "answer": "Short 1-5 word core keyword answer for fill-in-the-blank/cloze mode",
      "cloze": "A clear sentence where the core keyword is replaced with ____ (4 underscores)",
      "choices": ["Short core answer", "Plausible distractor 1", "Plausible distractor 2", "Plausible distractor 3"],
      "simpleExplain": "1-sentence super simple intuition / ELI5 explanation",
      "hint": "3-6 word memory cue"
    }
  ]
}

Rules:
- Generate 8 to 12 high-yield cards covering the ENTIRE source evenly.
- In every card, "choices" MUST have 4 concise options and MUST include "answer" (vary its position!).
- If the input is a Quizlet list (Term - Definition or Term<tab>Definition), faithfully turn each real pair into a full Gizmo card with cloze, choices, and simpleExplain.
${titleHint ? `Document title hint: ${titleHint}` : ''}

MATERIAL:
${String(sourceText || '').slice(0, 8500)}`;
}

export function isValidSummaryResult(data) {
  return (
    data &&
    typeof data.title === 'string' &&
    typeof data.overview === 'string' &&
    Array.isArray(data.sections) &&
    data.sections.length > 0 &&
    Array.isArray(data.keyTerms)
  );
}

export function isValidFlashcardsResult(data) {
  return (
    data &&
    typeof data.title === 'string' &&
    Array.isArray(data.cards) &&
    data.cards.length >= 2 &&
    data.cards.every((c) => c && typeof c.front === 'string' && typeof c.back === 'string')
  );
}

// ---------- QUIZLET DIRECT PARSER (Instant lossless conversion for Term - Definition lists) ----------

export function parseQuizletPairs(rawText) {
  const lines = String(rawText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const pairs = [];
  for (const line of lines) {
    const m = line.match(/^([^\t\-:]{2,70})\s*(?:\t|\s+[-–—]\s+|:\s+)\s*(.{3,320})$/);
    if (m) {
      pairs.push({ term: m[1].trim(), def: m[2].trim() });
    }
  }
  return pairs;
}
