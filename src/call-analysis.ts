// Call analysis that runs on the saved transcript text, on this PC, with no
// network. It is deliberately extractive: every item IS a line of the call
// (shown with its own words and time), tagged by the cue words in it. A fixed
// rule can miss things, but it can never invent a task, owner or date. The
// recogniser writes CAPITALS with no punctuation, so cues are matched on text
// normalised to that form.
import type { CaptionLine } from './caption-board';
import { isQuestion } from './question-detect';

export type Category =
  | 'action'
  | 'decision'
  | 'deadline'
  | 'scope'
  | 'question';

export type AnalysisItem = {
  category: Category;
  line: CaptionLine;
  // Who the words give the job to; null when they do not say.
  owner: string | null;
  // The date words exactly as they appear ("NEXT WEEK"); null when none.
  when: string | null;
};

const DAY = 'MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY';
const MONTH =
  'JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER';
const ORDINAL =
  '(?:TWENTY |THIRTY )?(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH)|TENTH|ELEVENTH|TWELFTH|(?:THIR|FOUR|FIF|SIX|SEVEN|EIGH|NINE)TEENTH|TWENTIETH|THIRTIETH';
const WHEN = new RegExp(
  `\\b(THE (?:${ORDINAL})(?! (?:ONE|TIME|DESIGN|OPTION))|END OF (?:THE )?(?:DAY|WEEK|MONTH|QUARTER|YEAR)|(?:NEXT|THIS) (?:WEEK|MONTH|QUARTER|YEAR|${DAY})|IN (?:\\d+|A|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|TEN) (?:DAYS?|WEEKS?|MONTHS?)|(?:${MONTH})(?: \\d{1,2}(?:ST|ND|RD|TH)?)?|${DAY}|TOMORROW|TONIGHT|TODAY)\\b`,
);

const DECISION =
  /\b(WE DECIDED|WE'VE DECIDED|DECIDED TO|WE DECIDED|AGREED(?! WITH)|WE'RE GOING WITH|WE ARE GOING WITH|GO WITH|THE DECISION IS|FINAL ANSWER|SETTLED ON|THE PLAN IS TO|APPROVED|MADE UP (MY|OUR) MIND|(WE'LL|WE WILL|WE'RE|WE ARE) (GOING TO )?STICK(ING)? WITH|(WE'RE|WE ARE) NOT (GONNA|GOING TO)|(WE'RE|WE ARE) NOT GOING WITH|LET'S NOT|SCRATCH THAT|WE VOTED)\b/;
// Words that hand a job to the speaker, to the other side, or to both.
const SELF =
  /\b(I WILL|I'LL|I AM GOING TO|I'M GOING TO|I NEED TO|I CAN (DO|SEND|SORT|BRING|BOOK|CALL|GRAB|TAKE|PICK UP|DRAFT|FIX|GET(?! BEHIND))|PUT IT ON ME|SENDING (IT|THAT) NOW|I SHOULD BE ABLE TO|LEAVE (\w+ ){1,3}WITH ME|I'M HAPPY TO|CONSIDER IT DONE|I'M ON IT|MY JOB IS TO|THAT'S ON ME|GIVE ME (UNTIL|TILL)|LET ME(?! KNOW))\b/;
const OTHER =
  /\b(CAN YOU|COULD YOU|WILL YOU|WOULD YOU|YOU NEED TO|YOU SHOULD|PLEASE SEND|SEND ME|LET ME KNOW|SEND (IT|THAT|THEM) TO ME|I NEED YOU TO|IF YOU COULD|IF YOU WOULDN'T MIND|ANY CHANCE YOU|MAKE SURE YOU|DON'T FORGET TO|DON'T (SEND|SHARE|PUBLISH|POST|ORDER|SIGN))\b|^(PLEASE )?(REMEMBER TO|MIND \w+ING)\b/;
const GROUP =
  /\b(WE WILL|WE'LL|WE NEED TO|WE SHOULD|WE HAVE TO|WE'RE GOING TO|WE ARE GOING TO|LET'S|FOLLOW UP|SOMEONE (NEEDS|HAS) TO|\w+'S GOING TO (PICK|SEND|BRING|CALL|BOOK|SORT|DROP)|COULD WE)\b/;
const DEADLINE =
  /\b(DEADLINE|DUE DATE|DUE|(HAS|HAVE|NEEDS?) TO BE (IN|DONE|FINISHED|READY|SENT)|BEFORE (THE )?END OF|AIMING FOR|CUT ?OFF|NO LATER THAN|EXPIRES|(DAYS?|WEEKS?|MONTHS?)('S)? NOTICE)\b/;
const SCOPE =
  /\b(SCOPE|DELIVERABLES?|REQUIREMENTS?|MILESTONES?|OUT OF SCOPE|IN SCOPE|NOT PART OF (THIS|THE)|(QUOTE|BILL|CHARGE|PRICE) (IT |THAT |THIS )?SEPARATELY|(DOES NOT|DOESN'T|WON'T|WILL NOT) (COVER|INCLUDE)|NOT INCLUDED|BUDGET IS|PART OF WHAT WE AGREED|ITS OWN QUOTE)\b/;

export const normalise = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^A-Z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const youOrThem = (side: 'you' | 'others') =>
  side === 'you' ? 'You' : 'The other person';

// The same words used to say something did not or need not happen.
const DENIED =
  /\b((HAVEN'T|HAVE NOT|HASN'T|NEVER|DIDN'T|NOT YET) (AGREED|DECIDED)|(WON'T|WILL NOT|NOT GOING TO) (GO WITH|GOING WITH)|NO (DEADLINE|DUE DATE)|(DON'T|DOESN'T|DO NOT) (NEED|HAVE) TO|NOBODY NEEDS)\b/;

// "If we moved we would..." and "I would have..." hand nobody a job.
const WHAT_IF = /\bIF (WE|I|THEY)\b.*\b(WOULD|COULD)\b|\b(WOULD|COULD) HAVE\b/;

// Stock phrases that only look like a request, a promise or a plan.
const FIGURE =
  /\b((CAN|COULD|WOULD) YOU (BELIEVE|IMAGINE)|LET ME THINK|LET'S BE HONEST|I(?: WILL|'LL) (SAY|TELL YOU)|WE SHOULD ALL BE SO|YOU SHOULD SEE|^HOW ARE YOU( DOING)?( TODAY)?$|CAN YOU HEAR ME|DON'T YOU DARE|LET'S GO QUICK|WE SHOULD (HANG OUT|CATCH UP) SOMETIME|DID ANYONE SEE|I(?:'LL| WILL| NEED TO| AM GOING TO|'M GOING TO) (PROBABLY )?(JUST )?(WATCH|SIT|SLEEP|RELAX|CHILL|EAT))\b/;

export function analyse(lines: CaptionLine[]): AnalysisItem[] {
  const items: AnalysisItem[] = [];
  for (const line of lines) {
    // Speech recognition often drops the apostrophe in "let's".
    let t = normalise(line.text).replace(
      /(^|\b(?:OKAY|THEN|SO|NO|AND) )LETS\b/g,
      "$1LET'S",
    );
    // A denial only cancels its own half: "no need to X but I'll Y" keeps Y.
    t = t
      .split(' BUT ')
      .filter((half) => !DENIED.test(half))
      .join(' BUT ');
    if (!t || FIGURE.test(t)) continue;
    // A what-if hands nobody a job, but it can still ask something.
    if (WHAT_IF.test(t)) {
      // "would I", the other way round from "I would", is how it is asked.
      if (isQuestion(line.text) || /\bWOULD (I|WE|YOU)\b/.test(t))
        items.push({ category: 'question', line, owner: null, when: null });
      continue;
    }
    const when = WHEN.exec(t)?.[1] ?? null;
    let category: Category | null = null;
    let owner: string | null = null;
    // "That wasn't part of what we agreed" is about scope, not a new decision.
    if (/\bPART OF WHAT WE AGREED\b/.test(t)) category = 'scope';
    // "What would you say is..." asks for an answer, not for a job done.
    else if (/^(\w+ ){0,3}(WHAT|HOW) (WOULD|DO|DID) YOU\b/.test(t))
      category = 'question';
    else if (DECISION.test(t)) category = 'decision';
    else if (SELF.test(t)) {
      category = 'action';
      owner = youOrThem(line.side);
    } else if (OTHER.test(t)) {
      category = 'action';
      owner = youOrThem(line.side === 'you' ? 'others' : 'you');
    } else if (GROUP.test(t)) category = 'action';
    else if (DEADLINE.test(t) || (when && /\b(BY|BEFORE)\b/.test(t)))
      category = 'deadline';
    else if (SCOPE.test(t)) category = 'scope';
    else if (isQuestion(line.text)) category = 'question';
    if (category) items.push({ category, line, owner, when });
  }
  return items.sort((a, b) => a.line.startSec - b.line.startSec);
}
