const BLOCKED_TERMS = [
  'buy followers',
  'free crypto giveaway',
  'click here spam',
  'scam',
  'phishing',
  'hate speech',
  'slur',
];

export interface ToxicityResult {
  score: number;
  flagged: boolean;
  reasons: string[];
}

/**
 * Lightweight toxicity & spam scoring heuristic stub.
 * Scores text in [0, 1] and flags content when score >= 0.7.
 */
export function evaluateToxicity(text: string): ToxicityResult {
  if (!text) return { score: 0, flagged: false, reasons: [] };
  const lower = text.toLowerCase();
  const reasons: string[] = [];
  let score = 0;

  for (const term of BLOCKED_TERMS) {
    if (lower.includes(term)) {
      score += 0.45;
      reasons.push(`Matched rule term: "${term}"`);
    }
  }

  const linkCount = (text.match(/https?:\/\//gi) || []).length;
  if (linkCount >= 4) {
    score += 0.35;
    reasons.push(`Excessive links (${linkCount})`);
  }

  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 20) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length > 0.8) {
      score += 0.25;
      reasons.push('Excessive uppercase shouting');
    }
  }

  const clamped = Math.min(1, Number(score.toFixed(2)));
  return {
    score: clamped,
    flagged: clamped >= 0.7,
    reasons,
  };
}

export function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(?:^|\s)@([a-zA-Z0-9_-]{2,32})/g) || [];
  const usernames = matches.map((m) => m.trim().slice(1).toLowerCase());
  return Array.from(new Set(usernames));
}
