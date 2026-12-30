// Tests for spotting a question in recognised speech. The recogniser writes
// capital letters and no punctuation, so detection goes by the opening words.
import { describe, expect, it } from 'vitest';
import { isQuestion } from './question-detect';

describe('isQuestion', () => {
  it('spots questions that open with what, why, how, when, where, who or which', () => {
    for (const t of [
      'WHAT IS YOUR BIGGEST STRENGTH',
      'why did you leave your last job',
      'How would you handle a late project',
      'when can you start',
      'WHERE DO YOU SEE YOURSELF IN FIVE YEARS',
      'who was on that team',
      'which tools did you use',
    ]) {
      expect(isQuestion(t), t).toBe(true);
    }
  });

  it('spots yes/no questions and requests that open with can, could, would, do, tell me', () => {
    for (const t of [
      'CAN YOU TELL ME ABOUT YOURSELF',
      'could you walk me through that',
      'would you be open to relocating',
      'do you have any questions for us',
      'TELL ME ABOUT A TIME YOU FAILED',
      'walk me through your resume',
      'is there anything you would change',
    ]) {
      expect(isQuestion(t), t).toBe(true);
    }
  });

  it('looks past a few opening filler words', () => {
    expect(isQuestion('OKAY SO WHAT DO YOU DO TODAY')).toBe(true);
    expect(isQuestion('and how long were you there')).toBe(true);
    expect(isQuestion('um so tell me about your last role')).toBe(true);
  });

  it('trusts a question mark when the text has one', () => {
    expect(isQuestion('You started in March, right?')).toBe(true);
  });

  it('does not take statements for questions', () => {
    for (const t of [
      'THANKS FOR JOINING US TODAY',
      'I WAS THE LEAD ON THAT PROJECT',
      'we are a team of twelve',
      'that is what I would do',
      'how it works is simple',
      'WHO KNOWS',
      '',
    ]) {
      expect(isQuestion(t), t).toBe(false);
    }
  });

  it('ignores one-word fragments', () => {
    expect(isQuestion('what')).toBe(false);
    expect(isQuestion('how')).toBe(false);
  });
});
