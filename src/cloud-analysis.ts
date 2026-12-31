// Optional cloud analysis (off by default): the transcript TEXT is sent to the
// owner's own Anthropic account with the owner's own key. Pure helpers only:
// what is sent, how the reply is checked against the real transcript, and the
// rule that blocks all other network traffic. Nothing here touches the network.
import type { CaptionLine } from './caption-board';
import { normalise, type AnalysisItem, type Category } from './call-analysis';
import { formatElapsed } from './format-time';

export const CLOUD_URL = 'https://api.anthropic.com/v1/messages';
export const CLOUD_MODEL = 'claude-haiku-5-5';
export const MAX_CLOUD_LINES = 3000;

const CATEGORIES: Category[] = [
  'action',
  'decision',
  'deadline',
  'scope',
  'question',
];

const INSTRUCTIONS = `You analyse the transcript of a call. Lines are numbered: "N [mm:ss] You|Other: words". "You" is the person who recorded the call. The text has no punctuation and may contain recognition mistakes.
Use only what the transcript says. Never invent a task, owner, date or fact. If an owner or date is not stated, use null.
Reply with JSON only, in this shape:
{"summary":[{"text":"short bullet","line":N}],"items":[{"category":"action|decision|deadline|scope|question","line":N,"owner":"You"|"The other person"|null,"when":"the date words exactly as said"|null}]}
Every summary bullet and item must cite the one line number it comes from.`;

export function buildRequest(
  lines: CaptionLine[],
  model: string,
): { url: string; body: string } {
  const transcript = lines
    .map(
      (l, i) =>
        `${i + 1} [${formatElapsed(Math.floor(l.startSec))}] ${l.side === 'you' ? 'You' : 'Other'}: ${l.text}`,
    )
    .join('\n');
  return {
    url: CLOUD_URL,
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: INSTRUCTIONS,
      messages: [{ role: 'user', content: transcript }],
    }),
  };
}

export type CloudResult = {
  summary: { text: string; line: CaptionLine }[];
  items: AnalysisItem[];
};

// A reply is trusted only as far as it can be checked: a cited line must
// exist, a date must appear in that line, an owner must be one of the two
// sides. Anything else is dropped or emptied.
export function parseReply(
  reply: string,
  lines: CaptionLine[],
): CloudResult | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let data: { summary?: unknown; items?: unknown };
  try {
    data = JSON.parse(reply.slice(start, end + 1));
  } catch {
    return null;
  }
  const lineAt = (n: unknown) =>
    typeof n === 'number' && Number.isInteger(n) ? lines[n - 1] : undefined;
  const result: CloudResult = { summary: [], items: [] };
  for (const s of Array.isArray(data.summary) ? data.summary : []) {
    const line = lineAt(s?.line);
    if (line && typeof s.text === 'string' && s.text.trim())
      result.summary.push({ text: s.text.trim().slice(0, 300), line });
  }
  for (const i of Array.isArray(data.items) ? data.items : []) {
    const line = lineAt(i?.line);
    if (!line || !CATEGORIES.includes(i.category)) continue;
    const said = typeof i.when === 'string' ? normalise(i.when) : '';
    const when = said && normalise(line.text).includes(said) ? said : null;
    const owner =
      i.owner === 'You' || i.owner === 'The other person' ? i.owner : null;
    result.items.push({ category: i.category, line, owner, when });
  }
  result.items.sort((a, b) => a.line.startSec - b.line.startSec);
  return result;
}

// Whether the owner must be asked, in a system popup the page cannot answer,
// before cloud analysis is left on: when it is being switched on or its key is
// being replaced.
export function needsCloudConsent(
  wasEnabled: boolean,
  willBeOn: boolean,
  key: unknown,
): boolean {
  const newKey = typeof key === 'string' && key.trim() !== '';
  return willBeOn && (!wasEnabled || newKey);
}

// The app makes no internet request of its own. The one exception is the
// cloud call, while it is running, to the one address above.
// installed: the packaged app, which has no development server to talk to.
export function allowRequest(
  url: string,
  cloudCallActive: boolean,
  installed = false,
): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  // A file address with a host is a network share: another computer.
  if (u.protocol === 'file:') {
    return u.host === '' && !u.pathname.startsWith('//');
  }
  if (!/^(https?|wss?):$/.test(u.protocol)) return true;
  if (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    return !installed;
  return cloudCallActive && u.href === CLOUD_URL;
}
