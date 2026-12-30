// The phrase finder against the ways people actually talk: indirect promises and
// requests, denials, "what if" talk and figures of speech. Invented lines.
import { describe, expect, it } from 'vitest';
import { analyse } from './call-analysis';

const got = (text: string, side: 'you' | 'others' = 'you') =>
  analyse([{ side, text: text.toUpperCase(), startSec: 0, endSec: 3 }])[0];

const none = (lines: string[]) =>
  lines.forEach((t) => expect(got(t), t).toBeUndefined());
const all = (category: string, lines: string[], owner?: string) =>
  lines.forEach((t) => {
    expect(got(t)?.category, t).toBe(category);
    if (owner) expect(got(t)?.owner, t).toBe(owner);
  });

describe('things that are not items', () => {
  it('ignores denials', () => {
    none([
      "we haven't agreed on a price yet",
      'we never agreed to that',
      "we won't go with the blue one",
      'there is no deadline for this',
      "we're not billing monthly after all",
      "you don't need to send anything",
    ]);
  });

  it('ignores what-if talk', () => {
    none([
      'if we decided to move we would need a bigger van',
      'i would have sent it yesterday if i had it',
    ]);
  });

  it('ignores figures of speech', () => {
    none([
      'can you believe the weather',
      'could you imagine living there',
      'would you believe it',
      'let me think',
      "let's be honest it was a bad film",
      'i will say the food was great',
      "i'll tell you what that match was something",
      "i'll probably just watch something tonight",
      "i need to sit down it's been a long day",
      'we should all be so lucky',
      'you should see the garden now',
      'i agreed with my sister about that for once',
      'how are you doing today',
    ]);
  });
});

describe('promises said indirectly', () => {
  it('gives them to the speaker', () => {
    all(
      'action',
      [
        'i can get the logo files to you next week',
        'i should be able to send the photos on monday',
        'leave the invoice with me',
        "i'm happy to set up the meeting",
        'consider it done',
        "i'm on it",
        'my job is to chase the printer',
        "that's on me i'll fix the form",
        "give me until tuesday and it's done",
      ],
      'You',
    );
    expect(got('i can get behind that idea')).toBeUndefined();
    expect(got('i can see why that would be annoying')).toBeUndefined();
  });
});

describe('requests said indirectly', () => {
  it('gives them to the listener', () => {
    all(
      'action',
      [
        'i need you to sign the form by wednesday',
        "it'd be great if you could share the slides",
        'any chance you could look at the budget',
        'would you mind sending over the contract',
        'mind giving the client a ring',
        'make sure you lock the side door',
        "don't forget to invite the accountant",
        'remember to water the plants',
        "send it to me when it's ready",
        "don't send the report until i say",
      ],
      'The other person',
    );
  });
});

describe('decisions, deadlines, scope and questions', () => {
  it('finds other ways of deciding', () => {
    all('decision', [
      'final answer is the oak flooring',
      "we've settled on the third of march",
      'so the plan is to launch in april',
      'approved go ahead and order it',
      "i've made up my mind we are cancelling the trip",
      "we'll stick with the current supplier",
      'we decided not to renew the hosting',
    ]);
  });

  it('finds other ways of naming a deadline', () => {
    all('deadline', [
      'the report has to be in by the fifteenth',
      'it needs to be finished before the end of the month',
      "we're aiming for the second week of january",
      'the cutoff is five pm on thursday',
      'no later than next friday please',
      'it expires on the twentieth',
    ]);
    none([
      'i was born in march',
      'we went there last tuesday',
      'the shop is closed on sunday',
    ]);
  });

  it('finds scope and questions', () => {
    all('scope', [
      'the website redesign is not part of this job',
      "that's extra we'd quote it separately",
      "it's not out of scope",
    ]);
    all('question', [
      'any idea when the parts arrive',
      'is the delivery included',
    ]);
  });
});

describe('a skipped half does not hide the other half', () => {
  it('keeps the promise after a "but"', () => {
    all('action', ["you don't need to print it but i'll send the file"], 'You');
  });

  it('keeps a what-if that is really a question', () => {
    all('question', [
      'if i did get it would i be starting right after new year',
    ]);
  });
});

describe('refusals and choices against', () => {
  it('keeps the promise before a "but"', () => {
    all('action', ["i'll send the file but you don't need to print it"], 'You');
  });

  it('reads let us without its apostrophe', () => {
    all('decision', ['OKAY THEN LETS NOT DO BOOKING THIS TIME']);
    none(['the upgrade lets not one person in without a badge']);
  });

  it('counts choosing against something as a decision', () => {
    all('decision', ["we're not going with the blue one"]);
  });
});
