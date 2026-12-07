import { evaluateToxicity, extractMentions } from './moderation.util';

describe('moderation.util', () => {
  it('flags obvious spam/toxicity over threshold', () => {
    const res = evaluateToxicity(
      'FREE CRYPTO GIVEAWAY! BUY FOLLOWERS NOW http://a.com http://b.com http://c.com http://d.com',
    );
    expect(res.flagged).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(0.7);
    expect(res.reasons.length).toBeGreaterThan(0);
  });

  it('allows normal technical discussion', () => {
    const res = evaluateToxicity(
      'How should we configure Socket.IO Redis adapter for horizontal scaling?',
    );
    expect(res.flagged).toBe(false);
    expect(res.score).toBeLessThan(0.7);
  });

  it('extracts unique @mentions cleanly', () => {
    const mentions = extractMentions(
      'Hey @Alice and @maya_mod, cc @alice — check this out!',
    );
    expect(mentions).toEqual(['alice', 'maya_mod']);
  });
});
