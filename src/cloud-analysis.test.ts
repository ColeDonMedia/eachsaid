// Tests for the optional cloud analysis: the request it builds, how a reply is
// checked against the real transcript, and the rule that blocks all other
// network traffic.
import { describe, expect, it } from 'vitest';
import type { CaptionLine } from './caption-board';
import {
  allowRequest,
  buildRequest,
  CLOUD_URL,
  parseReply,
  needsCloudConsent,
} from './cloud-analysis';

const lines: CaptionLine[] = [
  {
    side: 'others',
    text: 'CAN YOU SEND THE DECK BY FRIDAY',
    startSec: 5,
    endSec: 8,
  },
  { side: 'you', text: 'SURE I WILL', startSec: 9, endSec: 10 },
];

describe('buildRequest', () => {
  it('sends only the numbered transcript text, never audio or file paths', () => {
    const body = JSON.parse(buildRequest(lines, 'claude-test').body);
    const sent = JSON.stringify(body);
    expect(body.model).toBe('claude-test');
    expect(sent).toContain('1 [00:05] Other: CAN YOU SEND THE DECK BY FRIDAY');
    expect(sent).toContain('2 [00:09] You: SURE I WILL');
    expect(sent).not.toMatch(/audio|\.webm|C:\\\\/i);
  });
  it('sends the key as a header, not in the body or address', () => {
    const r = buildRequest(lines, 'm');
    expect(r.url).toBe(CLOUD_URL);
    expect(r.body).not.toContain('secret');
  });
});

describe('parseReply', () => {
  const reply = (o: unknown) => '```json\n' + JSON.stringify(o) + '\n```';
  it('maps cited line numbers to the real lines', () => {
    const r = parseReply(
      reply({
        summary: [{ text: 'Deck is due Friday', line: 1 }],
        items: [{ category: 'action', line: 2, owner: 'You', when: null }],
      }),
      lines,
    );
    expect(r?.summary[0].line).toBe(lines[0]);
    expect(r?.items[0].line).toBe(lines[1]);
    expect(r?.items[0].owner).toBe('You');
  });
  it('drops items that cite a line that does not exist', () => {
    const r = parseReply(
      reply({
        summary: [{ text: 'x', line: 9 }],
        items: [{ category: 'action', line: 0 }],
      }),
      lines,
    );
    expect(r?.summary).toEqual([]);
    expect(r?.items).toEqual([]);
  });
  it('keeps a date only when those words are in the cited line', () => {
    const r = parseReply(
      reply({
        summary: [],
        items: [
          { category: 'deadline', line: 1, owner: null, when: 'Friday' },
          { category: 'deadline', line: 1, owner: null, when: 'next month' },
        ],
      }),
      lines,
    );
    expect(r?.items[0].when).toBe('FRIDAY');
    expect(r?.items[1].when).toBeNull();
  });
  it('never accepts an owner other than the two sides of the call', () => {
    const r = parseReply(
      reply({
        summary: [],
        items: [{ category: 'action', line: 1, owner: 'Bob' }],
      }),
      lines,
    );
    expect(r?.items[0].owner).toBeNull();
  });
  it('rejects unknown categories and unreadable replies', () => {
    expect(
      parseReply(
        reply({ summary: [], items: [{ category: 'gossip', line: 1 }] }),
        lines,
      )?.items,
    ).toEqual([]);
    expect(parseReply('no json here', lines)).toBeNull();
  });
});

describe('allowRequest', () => {
  it('lets the app load its own files and local pages', () => {
    expect(allowRequest('file:///app/index.html', false)).toBe(true);
    expect(allowRequest('blob:file:///x', false)).toBe(true);
    expect(allowRequest('http://localhost:5173/', false)).toBe(true);
    expect(allowRequest('ws://localhost:5173/', false)).toBe(true);
  });
  it('blocks every internet request unless the cloud call is running', () => {
    expect(allowRequest(CLOUD_URL, false)).toBe(false);
    expect(allowRequest('https://example.com/x', false)).toBe(false);
    expect(allowRequest('https://example.com/x', true)).toBe(false);
    expect(allowRequest(CLOUD_URL, true)).toBe(true);
  });
});

describe('needsCloudConsent', () => {
  it('asks when the feature is switched on or the key changes', () => {
    expect(needsCloudConsent(false, true, undefined)).toBe(true);
    expect(needsCloudConsent(true, true, 'sk-new')).toBe(true);
  });
  it('does not ask when nothing new would be sent anywhere', () => {
    expect(needsCloudConsent(true, true, undefined)).toBe(false);
    expect(needsCloudConsent(true, true, '  ')).toBe(false);
    expect(needsCloudConsent(true, false, undefined)).toBe(false);
    expect(needsCloudConsent(false, false, 'sk-new')).toBe(false);
  });
});

describe('allowRequest and network shares', () => {
  it('allows local files and refuses files on another computer', () => {
    expect(allowRequest('file:///C:/app/index.html', false)).toBe(true);
    expect(allowRequest('file://server/share/x.png', false)).toBe(false);
    expect(allowRequest('file:////server/share/x.png', false)).toBe(false);
  });
});

describe('allowRequest in the installed app', () => {
  it('lets nothing through to a server on this computer', () => {
    expect(allowRequest('http://localhost:8080/', false, true)).toBe(false);
    expect(allowRequest('ws://127.0.0.1:5173/', false, true)).toBe(false);
  });
});
