import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { INITIAL_TOPICS } from '../data';
import type { Plan } from '../_lib/plan';
import PrioritiesShareCard from './PrioritiesShareCard';
import TwoPlansShareCard from './TwoPlansShareCard';

const plan = (values: number[]): Plan => ({
  points: Object.fromEntries(INITIAL_TOPICS.map((topic, i) => [topic.id, values[i]])),
  subFiles: [],
});
const [mine, theirs] = [[31, 19, 17, 14, 12, 7], [9, 36, 23, 16, 11, 5]];

const pictures = (['story', 'square'] as const).flatMap((format) => [
  { name: `one plan, ${format}`, shown: mine, question: 'وأنت، كيف توزّع 100 نقطة؟', card: <PrioritiesShareCard plan={plan(mine)} themeId="nili" format={format} /> },
  { name: `two plans, ${format}`, shown: [...mine, ...theirs], question: 'وأنت، كم تتفق معنا؟', card: <TwoPlansShareCard mine={plan(mine)} theirs={plan(theirs)} themeId="nili" format={format} /> },
]);

describe.each(pictures)('the picture of $name', ({ shown, question, card }) => {
  const html = renderToStaticMarkup(card);

  it('names every file and gives its points', () => {
    for (const { shortName } of INITIAL_TOPICS) expect(html).toContain(shortName);
    for (const points of shown) expect(html).toMatch(new RegExp(`>${points}%?<`));
  });

  it('asks whoever sees it a question', () => {
    expect(html).toContain(question);
  });

  // The export copies the page and starts its animations over, so a moving part is caught at its first, empty frame.
  it('holds nothing that moves', () => {
    expect(html).not.toContain('class="sz-');
  });

  it('is drawn in plain colours, not in tokens a copied drawing cannot read', () => {
    expect(html).not.toContain('var(');
  });
});
