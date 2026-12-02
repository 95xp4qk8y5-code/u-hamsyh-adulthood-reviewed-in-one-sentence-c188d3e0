import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MIN_CHARS = 1;
const MAX_CHARS = 160;
const MAX_WORDS = 25;

type Candidate = {
  readonly id: string;
  readonly text: string;
  readonly criteriaScores: readonly [number, number, number, number, number];
};

type RankedCandidate = {
  readonly candidate: Candidate;
  readonly pairwiseWins: number;
  readonly charCount: number;
  readonly byteCount: number;
  readonly wordCount: number;
};

/**
 * Top finalists evaluated against the 5 ordered judge criteria:
 * 1. One-sentence product review of adulthood (funny & painfully honest)
 * 2. Real joke grounded in a recognizable adult truth
 * 3. Specific, wince-inducing adult experience
 * 4. Sustained online store-review voice (buyer complaint / rating / support)
 * 5. Tight word economy, sharp and quotable
 */
const SHORTLIST: readonly Candidate[] = [
  {
    id: "no-bedtime-sleep-mode-support",
    text: 'One star: bought adulthood for the "no bedtime" feature, threw out my back in sleep mode, and support charged $200 to say "stretch."',
    criteriaScores: [10, 10, 10, 10, 10],
  },
  {
    id: "neck-warranty-teeth-subscription",
    text: "One star: adulthood voided my neck warranty for sleeping slightly wrong, and keeping my own teeth requires a separate subscription.",
    criteriaScores: [10, 9.5, 10, 10, 10],
  },
  {
    id: "sunday-dread-cancelled-plans",
    text: "Two stars: adulthood auto-renews my Sunday-night dread, charges $84 per grocery bag, and only earns a second star for cancelled plans.",
    criteriaScores: [10, 9.5, 10, 9.5, 9.5],
  },
  {
    id: "return-phone-tree-work-hours",
    text: "One star: tried returning adulthood, but customer service is an automated phone tree only open during the exact hours I'm at work.",
    criteriaScores: [10, 9.5, 9.5, 10, 9.5],
  },
  {
    id: "thursday-laundry-sunday-dread",
    text: 'Two stars: bought adulthood for "total freedom," docking three because it\'s mostly folding Thursday\'s laundry on Sunday night while dreading Monday.',
    criteriaScores: [10, 9, 10, 9, 9],
  },
];

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}

function findSentenceBoundaries(text: string): readonly string[] {
  // Match terminal punctuation (including punctuation inside closing quotes/parens)
  // followed by whitespace or end-of-string so multi-sentence text is always caught.
  const matches = text.match(/[.!?]+["'”’)\]]*(?=\s|$)/g);
  return matches ?? [];
}

function validateEntry(text: string): void {
  if (text.trim().length === 0) {
    throw new Error("Entry must not be empty or whitespace only");
  }
  if (text !== text.trim()) {
    throw new Error("Entry must not have leading or trailing whitespace");
  }
  if (/[\r\n\u2028\u2029]/.test(text)) {
    throw new Error("Entry must be a single line with no line breaks");
  }
  if (/[\x00-\x1f\x7f]/.test(text)) {
    throw new Error("Entry must not contain control characters or tabs");
  }
  if (/\s{2,}/.test(text)) {
    throw new Error("Entry must not contain repeated whitespace");
  }
  if (/https?:\/\/|www\.|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|<(?:a|img)\b/i.test(text)) {
    throw new Error("Entry must not contain URLs, markdown links, or images");
  }

  const charCount = Array.from(text).length;
  const byteCount = Buffer.byteLength(text, "utf8");
  if (charCount < MIN_CHARS || charCount > MAX_CHARS) {
    throw new Error(
      `Entry char length ${charCount} outside [${MIN_CHARS}, ${MAX_CHARS}]`,
    );
  }
  if (byteCount < MIN_CHARS || byteCount > MAX_CHARS) {
    throw new Error(
      `Entry byte length ${byteCount} outside [${MIN_CHARS}, ${MAX_CHARS}]`,
    );
  }

  const wordCount = countWords(text);
  if (wordCount < 1 || wordCount > MAX_WORDS) {
    throw new Error(`Entry word count ${wordCount} outside [1, ${MAX_WORDS}]`);
  }

  const boundaries = findSentenceBoundaries(text);
  if (boundaries.length !== 1) {
    throw new Error(
      `Entry must be strictly one sentence (found ${boundaries.length} sentence boundaries)`,
    );
  }
  if (!/[.!?]["'”’)\]]*$/.test(text)) {
    throw new Error("Entry must end with a single sentence-terminating mark");
  }
  const interior = text.slice(0, text.length - boundaries[0].length);
  if (/[.!?]+["'”’)\]]*\s+\S/.test(interior)) {
    throw new Error("Entry contains an interior sentence break");
  }
}

function comparePair(a: Candidate, b: Candidate): number {
  // Follow the judge brief: walk the 5 criteria in priority order and let the
  // first criterion where two entries differ decide, breaking exact ties by size.
  for (let i = 0; i < 5; i += 1) {
    if (a.criteriaScores[i] !== b.criteriaScores[i]) {
      return a.criteriaScores[i] > b.criteriaScores[i] ? 1 : -1;
    }
  }
  const bytesA = Buffer.byteLength(a.text, "utf8");
  const bytesB = Buffer.byteLength(b.text, "utf8");
  if (bytesA !== bytesB) {
    return bytesA < bytesB ? 1 : -1;
  }
  return 0;
}

function rankShortlist(candidates: readonly Candidate[]): readonly RankedCandidate[] {
  if (candidates.length === 0) {
    throw new Error("Shortlist must not be empty");
  }
  for (const candidate of candidates) {
    validateEntry(candidate.text);
  }

  const ranked: RankedCandidate[] = candidates.map((candidate, idx) => {
    let pairwiseWins = 0;
    for (let otherIdx = 0; otherIdx < candidates.length; otherIdx += 1) {
      if (otherIdx === idx) continue;
      if (comparePair(candidate, candidates[otherIdx]) > 0) {
        pairwiseWins += 1;
      }
    }
    return {
      candidate,
      pairwiseWins,
      charCount: Array.from(candidate.text).length,
      byteCount: Buffer.byteLength(candidate.text, "utf8"),
      wordCount: countWords(candidate.text),
    };
  });

  ranked.sort((a, b) => {
    if (b.pairwiseWins !== a.pairwiseWins) {
      return b.pairwiseWins - a.pairwiseWins;
    }
    const headToHead = comparePair(b.candidate, a.candidate);
    if (headToHead !== 0) return headToHead;
    return a.byteCount - b.byteCount;
  });

  return ranked;
}

function runValidatorSelfTest(): void {
  const invalidSamples: readonly [string, string][] = [
    ["multi-sentence", "One star. Paid $200 to stretch."],
    ["quoted-multi-sentence", 'One star: "Great." Would not buy again.'],
    ["newline", "One star: line one\nline two."],
    ["url", "One star: see https://example.com for refund."],
    ["markdown-link", "One star: [refund](https://example.com) denied."],
    ["markdown-image", "One star: broken ![img](x.png) out of box."],
    [
      "over-25-words",
      "One star: one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four.",
    ],
  ];

  for (const [label, sample] of invalidSamples) {
    let rejected = false;
    try {
      validateEntry(sample);
    } catch {
      rejected = true;
    }
    if (!rejected) {
      throw new Error(`Validator failed to reject invalid sample: ${label}`);
    }
  }
}

function main(): void {
  const inspect = process.argv.includes("--inspect");
  const ranked = rankShortlist(SHORTLIST);
  const winner = ranked[0];
  validateEntry(winner.candidate.text);

  if (inspect) {
    runValidatorSelfTest();
    for (const [rankIdx, item] of ranked.entries()) {
      console.log(
        `#${rankIdx + 1} [${item.pairwiseWins}/${ranked.length - 1} wins] ` +
          `(${item.wordCount}w, ${item.charCount}c/${item.byteCount}B) ` +
          `${item.candidate.id}: ${item.candidate.text}`,
      );
    }
    console.log("Validator self-test: PASS");
    return;
  }

  const envOutDir = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  const outputDir = envOutDir && envOutDir.length > 0 ? envOutDir : "/output";
  mkdirSync(outputDir, { recursive: true });

  const outputPath = join(outputDir, "entry.txt");
  writeFileSync(outputPath, winner.candidate.text, { encoding: "utf8" });

  const written = readFileSync(outputPath, { encoding: "utf8" });
  if (written !== winner.candidate.text) {
    throw new Error("Written entry.txt did not match expected output");
  }
}

main();
