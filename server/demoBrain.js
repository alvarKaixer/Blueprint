/**
 * Local Smart Demo Brain (Active ONLY when no GEMINI_API_KEY and no OPENROUTER_API_KEY are configured)
 *
 * Ensures Blueprint feels alive and genuinely useful during instant local previews before
 * API keys are added to .env. Analyzes the actual student notes, active topic key terms,
 * and spoken/typed Feynman explanations so every screen works end-to-end.
 */

function extractKeyTerms(text, limit = 5) {
  const stopWords = new Set([
    'about', 'above', 'after', 'again', 'against', 'their', 'there', 'these', 'those',
    'which', 'while', 'where', 'when', 'with', 'from', 'into', 'that', 'this', 'have',
    'will', 'would', 'could', 'should', 'being', 'been', 'through', 'between', 'under',
    'using', 'makes', 'takes', 'place', 'because', 'during', 'without', 'other', 'first',
    'second', 'third', 'called', 'known', 'allows', 'helps', 'creates', 'forms', 'study',
    'notes', 'topic', 'process', 'system', 'energy',
  ]);

  // Prefer capitalized multi-word phrases or domain-specific longer words
  const candidates = new Map();
  const capMatches = text.match(/\b[A-Z][a-zA-Z0-9-]{2,}(?:\s+[A-Z][a-zA-Z0-9-]{2,}){0,2}\b/g) || [];
  for (const m of capMatches) {
    const clean = m.trim();
    if (clean.length >= 3 && !stopWords.has(clean.toLowerCase())) {
      candidates.set(clean, (candidates.get(clean) || 0) + 3);
    }
  }
  const words = text.match(/\b[a-zA-Z][a-zA-Z0-9-]{5,}\b/g) || [];
  for (const w of words) {
    const lower = w.toLowerCase();
    if (!stopWords.has(lower)) {
      const titled = w[0].toUpperCase() + w.slice(1);
      candidates.set(titled, (candidates.get(titled) || 0) + 1);
    }
  }

  return [...candidates.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, limit);
}

export function demoOrganizeNotes(rawText, titleHint = '') {
  const cleaned = String(rawText || '').trim();
  const paragraphs = cleaned
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 25);

  const firstLine = cleaned.split('\n')[0]?.trim() || 'Study Notes';
  const materialTitle =
    titleHint.trim() || (firstLine.length <= 64 ? firstLine.replace(/^#+\s*/, '') : 'Organized Study Deck');

  const chunks =
    paragraphs.length >= 2
      ? paragraphs.slice(0, 6)
      : cleaned
          .split(/(?<=[.!?])\s+/)
          .reduce((acc, sentence) => {
            const last = acc[acc.length - 1];
            if (!last || last.length > 260) acc.push(sentence);
            else acc[acc.length - 1] = `${last} ${sentence}`;
            return acc;
          }, [])
          .slice(0, 5);

  const topics = (chunks.length ? chunks : [cleaned]).map((chunk, idx) => {
    const sentences = chunk.split(/(?<=[.!?])\s+/).filter(Boolean);
    const firstSentence = sentences[0] || chunk;
    const colonSplit = firstSentence.split(':');
    let title =
      colonSplit.length > 1 && colonSplit[0].length <= 48
        ? colonSplit[0].replace(/^#+\s*/, '').trim()
        : firstSentence.replace(/^#+\s*/, '').split(/\s+/).slice(0, 6).join(' ').replace(/[.,;:!?]+$/, '');
    if (title.length < 4) title = `Core Concept ${idx + 1}`;

    const summary = sentences.slice(0, 3).join(' ').slice(0, 340);
    const keyTerms = extractKeyTerms(chunk, 4);

    return {
      title,
      summary: summary.endsWith('.') || summary.endsWith('!') || summary.endsWith('?') ? summary : `${summary}.`,
      key_terms: keyTerms.length ? keyTerms : ['Core Mechanism', 'Key Concept'],
      source_excerpt: chunk.slice(0, 260),
    };
  });

  return {
    material_title: materialTitle,
    topics,
  };
}

export function demoFeynmanReply(topic, history) {
  const userTurns = history.filter((m) => m.role === 'user');
  const lastUser = userTurns[userTurns.length - 1]?.content || '';
  const allUserText = userTurns.map((m) => m.content.toLowerCase()).join(' ');
  const keyTerms = Array.isArray(topic.key_terms) ? topic.key_terms : [];

  // Find terms the student hasn't explained yet
  const unmentioned = keyTerms.filter((term) => !allUserText.includes(term.toLowerCase().split(' ')[0]));
  const mentioned = keyTerms.filter((term) => allUserText.includes(term.toLowerCase().split(' ')[0]));

  if (!lastUser.trim()) {
    return `Ooh, I'm trying to wrap my head around ${topic.title}! Could you explain how it works from the very beginning in your own words?`;
  }

  // Check if user sounds stuck or asks for a hint
  if (/\b(don'?t know|unsure|stuck|forgot|hint|help|no idea|confused)\b/i.test(lastUser)) {
    const hintTerm = unmentioned[0] || keyTerms[0] || 'the main step';
    return `No worries, let's take it slow! Your notes mention ${hintTerm} playing a big role here. What do you remember about what ${hintTerm} actually does?`;
  }

  // Short answer -> ask for deeper "why" or "how"
  if (lastUser.trim().split(/\s+/).length < 10) {
    const probe = unmentioned[0] || mentioned[0] || topic.title;
    return `Wait, that's a good start, I think I'm starting to picture it! Could you walk me through why ${probe} matters there or give me a quick everyday example?`;
  }

  // Probe an uncovered key term naturally
  if (unmentioned.length > 0) {
    const nextTerm = unmentioned[0];
    const ack = mentioned.length > 0
      ? `Aha, how you explained ${mentioned[mentioned.length - 1]} actually makes a lot of sense!`
      : `Oh interesting, I think I follow that part!`;
    return `${ack} Wait though—how does ${nextTerm} fit into all of that?`;
  }

  // All key terms mentioned -> ask for a synthesis / cause-and-effect check
  const turnIdx = userTurns.length % 3;
  if (turnIdx === 0) {
    return `Whoa, that really clicked for me! Just to make sure I didn't miss a piece, what would happen if that process suddenly stopped working?`;
  }
  if (turnIdx === 1) {
    return `That makes it way clearer than a textbook! If you had to explain ${topic.title} using a quick real-world analogy, what would you compare it to?`;
  }
  return `Nice, I feel like I'm finally getting ${topic.title}! What's the one trickiest step people usually mix up here, and why?`;
}

export function demoGenerateGapReport(topic, transcript) {
  const userText = transcript
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join(' ');
  const lower = userText.toLowerCase();
  const keyTerms = Array.isArray(topic.key_terms) ? topic.key_terms : [];

  const covered = keyTerms.filter((term) => {
    const token = term.toLowerCase().split(/\s+/)[0];
    return token.length > 2 && lower.includes(token);
  });
  const missed = keyTerms.filter((t) => !covered.includes(t));

  const explainedWell = [];
  if (covered.length > 0) {
    explainedWell.push(`You clearly connected ${covered.slice(0, 2).join(' and ')} in your own words.`);
  }
  if (userText.split(/\s+/).length >= 25) {
    explainedWell.push(`You broke down the big picture of ${topic.title} cleanly without relying on textbook jargon.`);
  }
  if (explainedWell.length === 0) {
    explainedWell.push(`You got started explaining ${topic.title} and worked through the opening idea.`);
  }

  const gaps = missed.slice(0, 3).map(
    (term) => `Explain how "${term}" connects to the rest of ${topic.title} and why it matters.`
  );
  if (gaps.length === 0) {
    gaps.push(`Try connecting ${topic.title} to a concrete cause-and-effect example to make recall effortless.`);
  }

  const misconceptions = [];
  if (userText.split(/\s+/).length < 15) {
    misconceptions.push(`Your explanation was quite brief—practice walking through each step out loud from start to finish.`);
  }

  const coverageRatio = keyTerms.length ? covered.length / keyTerms.length : 0.5;
  const suggestedStatus = coverageRatio >= 0.6 && userText.split(/\s+/).length >= 20 ? 'solid' : 'shaky';

  return {
    explained_well: explainedWell,
    gaps,
    misconceptions,
    suggested_status: suggestedStatus,
  };
}

export function demoGenerateQuiz(topic, report) {
  const keyTerms = Array.isArray(topic.key_terms) && topic.key_terms.length
    ? topic.key_terms
    : ['Core Concept', 'Key Mechanism', 'Primary Outcome'];
  const summarySentences = String(topic.summary || '')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const primarySummary = summarySentences[0] || `${topic.title} describes an essential mechanism from your notes.`;
  const secondarySummary = summarySentences[1] || `It links ${keyTerms.join(', ')} into one cohesive process.`;

  const questions = [
    {
      question: `Which statement best captures the main idea of "${topic.title}"?`,
      options: [
        primarySummary,
        `It is an unrelated side effect that stops ${keyTerms[0]} from occurring.`,
        `It completely replaces all cellular and conceptual pathways without inputs.`,
        `It only applies when none of the key terms are present.`,
      ],
      correct_index: 0,
      explanation: `Your notes directly define ${topic.title} this way: ${primarySummary}`,
    },
    {
      question: `Which key concept is directly tied to "${topic.title}" in your study notes?`,
      options: [
        'Thermal equilibrium inversion',
        keyTerms[0],
        'Static magnetic drift',
        'Unrelated baseline noise',
      ],
      correct_index: 1,
      explanation: `"${keyTerms[0]}" is one of the anchor terms highlighted in your notes for ${topic.title}.`,
    },
    {
      question: `When teaching "${topic.title}" using the Feynman technique, which detail should you be sure to include?`,
      options: [
        'Skip the underlying cause and memorize only the title.',
        'Avoid mentioning any steps or inputs involved.',
        secondarySummary,
        'Assume the outcome happens instantaneously with zero dependencies.',
      ],
      correct_index: 2,
      explanation: `Strong Feynman explanations connect the mechanism clearly: ${secondarySummary}`,
    },
    {
      question: `Which gap from your session should you reinforce next for "${topic.title}"?`,
      options: [
        'Ignoring all terminology permanently',
        'Reading the notes silently without recalling anything',
        'Memorizing page numbers instead of relationships',
        report.gaps?.[0] || `Explaining how ${keyTerms[keyTerms.length - 1]} drives the outcome`,
      ],
      correct_index: 3,
      explanation: `Targeted recall on your specific gap (${report.gaps?.[0] || keyTerms[keyTerms.length - 1]}) turns shaky understanding into solid mastery.`,
    },
    {
      question: `How can you verify you truly have a "Solid" grasp of ${topic.title}?`,
      options: [
        `Explain ${keyTerms.slice(0, 2).join(' and ')} simply out loud and answer "why" questions without peeking.`,
        'Highlight every sentence in your textbook in neon yellow.',
        'Copy the definition word-for-word without questioning how it works.',
        'Wait until exam morning to look at the summary.',
      ],
      correct_index: 0,
      explanation: `That's the heart of the Feynman technique: explaining the mechanism plainly and handling follow-up "why" and "how" questions proves true comprehension.`,
    },
  ];

  return { questions };
}

export function demoGenerateBlueprintGame(topics, title = 'Blueprint Tower') {
  const list = Array.isArray(topics) && topics.length > 0
    ? topics
    : [
        {
          title: 'Core Concepts',
          summary: 'Active recall strengthens memory pathways much faster than passive rereading.',
          key_terms: ['Active Recall', 'Spaced Repetition', 'Feynman Method'],
        },
      ];

  const pickTopic = (i) => list[i % list.length];
  const getTerms = (t) =>
    Array.isArray(t.key_terms) && t.key_terms.length > 0
      ? t.key_terms
      : ['Core Concept', 'Key Mechanism', 'Primary Outcome'];

  const firstSentence = (text, fallback) => {
    const s = String(text || '')
      .split(/(?<=[.!?])\s+/)
      .map((x) => x.trim())
      .find(Boolean);
    if (!s) return fallback;
    return s.length > 105 ? `${s.slice(0, 102)}...` : s;
  };

  const t0 = pickTopic(0);
  const t1 = pickTopic(1);
  const t2 = pickTopic(2);
  const terms0 = getTerms(t0);
  const terms1 = getTerms(t1);
  const terms2 = getTerms(t2);

  const wirePairs = [];
  const usedTerms = new Set();
  for (const t of list) {
    const terms = getTerms(t);
    for (const term of terms) {
      if (wirePairs.length >= 3) break;
      const clean = String(term).trim();
      if (!clean || usedTerms.has(clean.toLowerCase())) continue;
      usedTerms.add(clean.toLowerCase());
      wirePairs.push({
        term: clean.slice(0, 28),
        match: `Key pillar of ${t.title}`.slice(0, 56),
      });
    }
    if (wirePairs.length >= 3) break;
  }
  while (wirePairs.length < 3) {
    const idx = wirePairs.length + 1;
    wirePairs.push({
      term: `Blueprint Node ${idx}`,
      match: `Connects directly to ${t0.title}`.slice(0, 56),
    });
  }

  const rounds = [
    {
      type: 'beam',
      id: 'r1',
      topicTitle: t0.title,
      prompt: `Which load-bearing statement best defines "${t0.title}"?`,
      clue: `Check the core role of ${terms0[0]}`,
      options: [
        firstSentence(t0.summary, `${t0.title} drives the central mechanism in your notes.`),
        `It completely blocks ${terms0[0]} from ever happening.`,
        'It only applies when all system inputs are removed.',
        'It is an unrelated side note with zero real effect.',
      ],
      correctIndex: 0,
      explanation: `Solid! Your notes define ${t0.title} right there: ${firstSentence(t0.summary, t0.title)}`,
    },
    {
      type: 'fault',
      id: 'r2',
      topicTitle: t1.title,
      statement: `"${terms1[0]}" plays a direct role in how ${t1.title} works according to your blueprint.`,
      isSolid: true,
      explanation: `100% solid! "${terms1[0]}" is one of the anchor concepts inside ${t1.title}.`,
    },
    {
      type: 'beam',
      id: 'r3',
      topicTitle: t1.title,
      prompt: `Which key term belongs directly inside the "${t1.title}" schematic?`,
      clue: 'Spot the real anchor term from your deck',
      options: [
        'Static magnetic drift',
        terms1[0],
        'Reverse gravity buffer',
        'Unrelated baseline noise',
      ],
      correctIndex: 1,
      explanation: `Locked in! "${terms1[0]}" is a core building block of ${t1.title}.`,
    },
    {
      type: 'wire',
      id: 'r4',
      topicTitle: t0.title,
      prompt: 'Wire each key term to its matching blueprint subject.',
      pairs: wirePairs,
    },
    {
      type: 'fault',
      id: 'r5',
      topicTitle: t2.title,
      statement: `${t2.title} works completely on its own and has zero connection to "${terms2[0]}".`,
      isSolid: false,
      explanation: `Cracked claim! "${terms2[0]}" is directly tied to ${t2.title} in your notes.`,
    },
    {
      type: 'beam',
      id: 'r6',
      topicTitle: t2.title,
      prompt: `To lock in the top floor on "${t2.title}", which takeaway actually holds up?`,
      clue: `Connect ${terms2.slice(0, 2).join(' + ')}`,
      options: [
        'Skip how the mechanism works and memorize only the title.',
        'Assume the outcome happens randomly with no cause.',
        firstSentence(t2.summary, `Connecting ${terms2[0]} explains how ${t2.title} operates.`),
        'Ignore every key term when explaining it out loud.',
      ],
      correctIndex: 2,
      explanation: `Top floor secured! ${firstSentence(t2.summary, `${t2.title} ties everything together cleanly.`)}`,
    },
  ];

  return {
    title: String(title || t0.title || 'Blueprint Tower'),
    rounds,
  };
}
