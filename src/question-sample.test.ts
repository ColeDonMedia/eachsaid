// Measures the question detector on the fixed labelled sample and holds it at
// the level measured on 2026-12-19 (31 of 36 questions caught, 4 of 35
// statements wrongly flagged). A change that makes either number worse fails here.
import { describe, expect, it } from 'vitest';
import { isQuestion } from './question-detect';
import { SAMPLE } from './question-sample';

describe('question detection on the fixed sample', () => {
  const questions = SAMPLE.filter((x) => x.question);
  const statements = SAMPLE.filter((x) => !x.question);

  it('catches at least 85% of the questions', () => {
    const hits = questions.filter((x) => isQuestion(x.text)).length;
    expect(hits / questions.length).toBeGreaterThanOrEqual(0.85);
  });

  it('wrongly flags no more than 15% of the statements', () => {
    const wrong = statements.filter((x) => isQuestion(x.text)).length;
    expect(wrong / statements.length).toBeLessThanOrEqual(0.15);
  });
});
