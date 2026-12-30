// More of how people talk on calls, found by a second labelled set: dropped
// plans, jobs taken or handed out loosely, and greetings that look like tasks.
import { describe, expect, it } from 'vitest';
import { analyse } from './call-analysis';

const got = (text: string, side: 'you' | 'others' = 'you') =>
  analyse([{ side, text: text.toUpperCase(), startSec: 0, endSec: 3 }])[0];
const all = (category: string, lines: string[], owner?: string | null) =>
  lines.forEach((t) => {
    expect(got(t)?.category, t).toBe(category);
    if (owner !== undefined) expect(got(t)?.owner, t).toBe(owner);
  });

describe('how people talk on calls', () => {
  it('reads "let me know" as a request', () => {
    all(
      'action',
      ['find out and let me know because i need a headcount'],
      'The other person',
    );
    all('action', ['let me check the dates'], 'You');
  });

  it('finds what is and is not covered', () => {
    all('scope', [
      'it does not cover any mold behind the wall',
      "that doesn't include hauling",
      'our budget is three hundred dollars',
      "that wasn't part of what we agreed on",
    ]);
  });

  it('counts a choice not to do something', () => {
    all('decision', [
      "we're not gonna do heated floors",
      "let's not it was a headache with the labels",
      'actually no scratch that leave it where it is',
      'we voted and the date is may ninth',
    ]);
  });

  it('finds jobs taken or handed out loosely', () => {
    all('action', ['put it on me i guess', 'yep sending it now'], 'You');
    all('action', [
      'i can grab it',
      'i can take the permit',
      'someone needs to renew the certificate',
      "your dad's going to pick up the ham",
      "we'll swing by the tile place",
    ]);
    all(
      'action',
      ["if you wouldn't mind shooting me two references"],
      'The other person',
    );
  });

  it('finds a date something must happen by', () => {
    all('deadline', [
      'if i have them by the sixth we can still launch',
      "we'd need your card uploaded before friday",
      'i just need sixty days notice either way',
    ]);
  });

  it('leaves greetings and chat alone', () => {
    [
      'hey can you hear me okay',
      "don't you dare tell her i agreed",
      "okay let's go quick i've got a hard stop",
      'we should hang out sometime',
      'did anyone see the snow this morning',
    ].forEach((t) => expect(got(t), t).toBeUndefined());
  });

  it('keeps "what would you say" a question, not a task', () => {
    all('question', ['and what would you say is the hardest part']);
  });
});
