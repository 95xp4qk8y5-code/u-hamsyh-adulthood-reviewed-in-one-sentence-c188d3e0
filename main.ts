import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MIN_CHARS = 1;
const MAX_CHARS = 160;
const MAX_WORDS = 25;

type Candidate = {
  readonly id: string;
  readonly text: string;
  readonly criteriaScores: readonly [number, number, number, number, number];
  readonly tournamentWins: number;
};

/**
 * Top finalists from pairwise tournament scored against the 5 ordered judge criteria:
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
    tournamentWins: 4,
  },
  {
    id: "neck-warranty-teeth-subscription",
    text: "One star: adulthood voided my neck warranty for sleeping slightly wrong, and keeping my own teeth requires a separate subscription.",
    criteriaScores: [10, 9.5, 10, 10, 10],
    tournamentWins: 3,
  },
  {
    id: "sunday-dread-cancelled-plans",
    text: "Two stars: adulthood auto-renews my Sunday-night dread, charges $84 per grocery bag, and only earns a second star for cancelled plans.",
    criteriaScores: [10, 9.5, 10, 9.5, 9.5],
    tournamentWins: 2,
  },
  {
    id: "return-phone-tree-work-hours",
    text: "One star: tried returning adulthood, but customer service is an automated phone tree only open during the exact hours I'm at work.",
    criteriaScores: [10, 9.5, 9.5, 10, 9.5],
    tournamentWins: 1,
  },
  {
    id: "thursday-laundry-sunday-dread",
    text: 'Two stars: bought adulthood for "total freedom," docking three because it\'s mostly folding Thursday\'s laundry on Sunday night while dreading Monday.',
    criteriaScores: [10, 9, 10, 9, 9],
    tournamentWins: 0,
  },
];

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}

function countSentenceEndings(text: string): number {
  const withoutTrailingQuote = text.replace(/["'”’)\]]+$/, "");
  const matches = withoutTrailingQuote.match(/[.!?]+(?=\s|$)/g);
  return matches ? matches.length : 0;
}

function validateEntry(text: string): void {
  if (text.trim().length === 0) {
    throw new Error("Entry must not be empty or whitespace only");
  }
  if (text !== text.trim()) {
    throw new Error("Entry must not have leading or trailing whitespace");
  }
  if (/[\r\n]/.test(text)) {
    throw new Error("Entry must be a single line with no line breaks");
  }
  if (/https?:\/\/|www\.|!\[.*?\]\(.*?\)/i.test(text)) {
    throw new Error("Entry must not contain links or images");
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

  const sentenceEndings = countSentenceEndings(text);
  if (sentenceEndings !== 1) {
    throw new Error(
      `Entry must be strictly one sentence (found ${sentenceEndings} sentence endings)`,
    );
  }
}

function selectWinner(candidates: readonly Candidate[]): Candidate {
  if (candidates.length === 0) {
    throw new Error("Shortlist must not be empty");
  }
  for (const candidate of candidates) {
    validateEntry(candidate.text);
  }

  const ranked = [...candidates].sort((a, b) => {
    if (b.tournamentWins !== a.tournamentWins) {
      return b.tournamentWins - a.tournamentWins;
    }
    for (let i = 0; i < 5; i += 1) {
      if (b.criteriaScores[i] !== a.criteriaScores[i]) {
        return b.criteriaScores[i] - a.criteriaScores[i];
      }
    }
    return Buffer.byteLength(a.text, "utf8") - Buffer.byteLength(b.text, "utf8");
  });

  return ranked[0];
}

function main(): void {
  const winner = selectWinner(SHORTLIST);
  validateEntry(winner.text);

  const envOutDir = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  const outputDir = envOutDir && envOutDir.length > 0 ? envOutDir : "/output";
  mkdirSync(outputDir, { recursive: true });

  const outputPath = join(outputDir, "entry.txt");
  writeFileSync(outputPath, winner.text, { encoding: "utf8" });

  const written = readFileSync(outputPath, { encoding: "utf8" });
  if (written !== winner.text) {
    throw new Error("Written entry.txt did not match expected output");
  }
}

main();
