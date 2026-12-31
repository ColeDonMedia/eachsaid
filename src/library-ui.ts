// The "Past calls" part of the window: a paged list, a search across all
// transcripts, and one call opened beside its audio player. Every piece of
// text, including what was said in a call, is set with textContent only.
import { keepFocus } from './keep-focus';
import { formatElapsed } from './format-time';
import { CallPager } from './call-pager';
import { talkTime, talkTimeText } from './talk-time';
import { formatLength, formatSize } from './format-call';
import type { CallSummary, SearchHit } from './call-library';
import type { CaptionLine } from './caption-board';
import { setupSttUi, type SttBridge } from './cloud-stt-ui';
import { setupBetterUi, type BetterBridge } from './better-ui';
import { analyse, type AnalysisItem, type Category } from './call-analysis';
import type { CloudResult } from './cloud-analysis';
import {
  setupLocalSummaryUi,
  type LocalSummaryBridge,
} from './local-summary-ui';
import {
  setupSpeakersUi,
  type SpeakersBridge,
  type SpokenResult,
} from './speakers-ui';
import { setupPlayback, type PlaybackBridge } from './playback-ui';

type Opened = {
  lines: (CaptionLine & { pinned?: boolean; speaker?: string })[];
  damaged: number;
  audio: Uint8Array | null;
  seconds?: number | null;
  speakers?: SpokenResult['speakers'];
  marks?: number[];
};

export type LibraryBridge = {
  list: (
    offset: number,
  ) => Promise<{ calls: CallSummary[]; total: number } | null>;
  search: (query: string) => Promise<SearchHit[]>;
  open: (id: string) => Promise<Opened | null>;
  exportCall: (
    id: string,
    format: 'srt' | 'vtt' | 'txt' | 'md',
  ) => Promise<'saved' | 'cancelled' | 'failed'>;
  copyCall: (id: string) => Promise<'copied' | 'failed'>;
  deleteCall: (
    id: string,
  ) => Promise<'deleted' | 'cancelled' | 'not-found' | 'recording' | 'failed'>;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : 'Unknown date';

export type AnalysisBridge = {
  status: () => Promise<{ enabled: boolean } | null>;
  run: (id: string) => Promise<{ result: string; data?: CloudResult }>;
};

const CLOUD_PROBLEMS: Record<string, string> = {
  off: 'Cloud analysis is turned off in Settings.',
  'no-key': 'The saved key could not be read. Enter it again in Settings.',
  'key-rejected':
    'Your AI account did not accept the key. Check it in Settings.',
  offline:
    'Could not reach your AI account. Check the internet connection and try again.',
  'too-long':
    'This call is too long to send in one go. The phrase-matching button still works.',
  empty: 'There is no transcript to analyse.',
  unreadable:
    'The AI answered in a form the app could not check, so nothing was shown. Try again.',
  failed: 'The analysis did not work. Nothing was shown. Try again later.',
};

export async function startLibraryUi(
  bridge: LibraryBridge,
  analysisBridge?: AnalysisBridge,
  speakersBridge?: SpeakersBridge,
  sttBridge?: SttBridge,
  summaryBridge?: LocalSummaryBridge,
  betterBridge?: BetterBridge,
  playbackBridge?: PlaybackBridge,
): Promise<{ reload: () => Promise<void> }> {
  const list = byId<HTMLUListElement>('call-list');
  const more = byId<HTMLButtonElement>('more-calls');
  const status = byId<HTMLElement>('library-status');
  const results = byId<HTMLUListElement>('search-results');
  const view = byId<HTMLElement>('call-view');
  const title = byId<HTMLElement>('call-title');
  const problem = byId<HTMLElement>('call-problem');
  const audio = byId<HTMLAudioElement>('call-audio');
  const lines = byId<HTMLOListElement>('call-lines');
  const form = byId<HTMLFormElement>('search-form');
  const input = byId<HTMLInputElement>('search');

  const playback = setupPlayback(playbackBridge);
  let openedFrom: HTMLElement | null = null;
  let openedId: string | null = null;
  let openedLines: CaptionLine[] = [];
  let openedAudio: Uint8Array | null = null;
  let openedSeconds: number | null = null;
  const analysisBox = byId<HTMLElement>('analysis');
  const actionStatus = byId<HTMLElement>('call-action-status');

  const itemButton = (
    text: string,
    onClick: (b: HTMLButtonElement) => void,
  ) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => onClick(b));
    li.append(b);
    return li;
  };

  const callLabel = (c: CallSummary) =>
    `${when(c.startedAt)} · ${formatLength(c.durationSec)} · ${formatSize(c.audioBytes)}${
      c.problem ? ` · ${c.problem}` : ''
    }`;

  // Search matches replace the list while they are showing, so the first match
  // is never pushed down below every saved call.
  const syncLists = () => {
    const inCall = !view.hidden;
    const searching = results.childElementCount > 0;
    list.hidden = inCall || searching;
    more.hidden = list.hidden || !pager.hasMore;
    results.hidden = inCall || !searching;
    form.hidden = inCall;
    status.hidden = inCall;
  };

  // The row that had keyboard focus when the rows were replaced.
  let focusedRow: string | null = null;
  const pager = new CallPager<CallSummary>((offset) => bridge.list(offset), {
    clear: () => {
      focusedRow = list.contains(document.activeElement)
        ? (document.activeElement?.textContent ?? null)
        : null;
      list.replaceChildren();
    },
    append: (c) =>
      list.append(
        itemButton(callLabel(c), (b) => void open(c.id, when(c.startedAt), b)),
      ),
  });

  const listStatus = () =>
    pager.total
      ? `${pager.total} saved ${pager.total === 1 ? 'call' : 'calls'}.`
      : 'No saved calls yet. Record one and it appears here.';

  const showMore = async () => {
    if (!(await pager.more())) return;
    syncLists();
    status.textContent = listStatus();
  };

  // A call was just saved. An open call and search matches stay as they are.
  const reload = async () => {
    if (!(await pager.reload())) return;
    syncLists();
    if (focusedRow !== null) {
      // Back to the same call, or the newest one if it is no longer listed.
      const rows = [...list.querySelectorAll('button')];
      (rows.find((b) => b.textContent === focusedRow) ?? rows[0])?.focus();
      focusedRow = null;
    }
    if (!results.childElementCount) status.textContent = listStatus();
  };

  // Draws the lines of the opened call; the other side shows its speaker name
  // when the voices have been labelled.
  const renderLines = (
    all: (CaptionLine & { pinned?: boolean; speaker?: string })[],
  ) => {
    keepFocus(lines, () => drawLines(all));
  };
  const drawLines = (
    all: (CaptionLine & { pinned?: boolean; speaker?: string })[],
  ) => {
    lines.replaceChildren();
    for (const l of all) {
      const who = l.side === 'you' ? 'You' : (l.speaker ?? 'Others');
      const li = itemButton(
        `${formatElapsed(Math.floor(l.startSec))}  ${who}: ${l.text}${l.pinned ? '  (pinned question)' : ''}`,
        () => jump(l.startSec),
      );
      li.className = 'line-item';
      lines.append(li);
    }
  };

  const speakersUi = speakersBridge
    ? setupSpeakersUi(
        speakersBridge,
        () =>
          openedId
            ? {
                id: openedId,
                audio: openedAudio,
                seconds: openedSeconds,
                hasOthers: openedLines.some((l) => l.side === 'others'),
              }
            : null,
        (result) => {
          openedLines = result.lines;
          renderLines(result.lines);
        },
      )
    : null;

  // After a cloud re-transcription the call is read again from disk.
  const sttUi = sttBridge
    ? setupSttUi(
        sttBridge,
        () =>
          openedId
            ? { id: openedId, audio: openedAudio, seconds: openedSeconds }
            : null,
        (id) => void reread(id),
      )
    : null;

  // The improved (or restored) words replace the old ones: show them in place,
  // without moving focus or tabs, and drop findings made from the old words.
  const reread = async (id: string) => {
    summaryUi?.forget(id);
    cloudDone.delete(id);
    const call = id === openedId ? await bridge.open(id) : null;
    if (!call || id !== openedId) return;
    openedLines = call.lines;
    analysisBox.replaceChildren();
    analysisBox.hidden = true;
    byId<HTMLButtonElement>('analyse-call').disabled = !call.lines.length;
    summaryUi?.open(id, call.lines.length > 0);
    renderLines(call.lines);
    showTalkTime(call.lines);
    speakersUi?.show(
      call.speakers ?? [],
      call.lines.some((l) => l.side === 'others'),
    );
  };
  const betterUi = betterBridge
    ? setupBetterUi(
        betterBridge,
        () =>
          openedId
            ? { id: openedId, audio: openedAudio, seconds: openedSeconds }
            : null,
        (id) => void reread(id),
      )
    : null;

  const showTalkTime = (shown: typeof openedLines) => {
    const talk = talkTime(shown);
    const note = byId<HTMLElement>('talk-time');
    note.textContent = talk ? talkTimeText(talk) : '';
    note.hidden = !talk;
  };

  async function open(
    id: string,
    label: string,
    from: HTMLElement,
    seekSec?: number,
  ) {
    const call = await bridge.open(id);
    if (!call) {
      status.textContent =
        'This call could not be opened. It may have been moved or deleted.';
      return;
    }
    openedFrom = from;
    byId('tab-transcript').click();
    openedId = id;
    actionStatus.textContent = '';
    lines.replaceChildren();
    const notes: string[] = [];
    playback.load(call.audio, call.seconds ?? null);
    if (!call.audio) notes.push('The audio for this call is missing or empty.');
    if (call.damaged) {
      notes.push(
        `${call.damaged} saved ${call.damaged === 1 ? 'line was' : 'lines were'} damaged and left out.`,
      );
    }
    if (!call.lines.length)
      notes.push('No transcript was saved for this call.');
    problem.textContent = notes.join(' ');
    problem.hidden = notes.length === 0;
    title.textContent = `Call from ${label}`;
    openedLines = call.lines;
    analysisBox.replaceChildren();
    analysisBox.hidden = true;
    void refreshCloud();
    byId<HTMLButtonElement>('analyse-call').disabled = !call.lines.length;
    summaryUi?.open(id, call.lines.length > 0);
    renderLines(call.lines);
    showTalkTime(call.lines);
    const marks = call.marks ?? [];
    byId('mark-list').replaceChildren(
      ...marks.map((sec) =>
        itemButton(`Marked at ${formatElapsed(sec)}`, () => jump(sec)),
      ),
    );
    byId('marks').hidden = marks.length === 0;
    openedAudio = call.audio;
    openedSeconds = call.seconds ?? null;
    const earlier = cloudDone.get(id);
    if (earlier) showCloud(earlier);
    void sttUi?.refresh();
    void betterUi?.refresh();
    speakersUi?.show(
      call.speakers ?? [],
      call.lines.some((l) => l.side === 'others'),
    );
    view.hidden = false;
    syncLists();
    if (seekSec !== undefined && call.audio) {
      audio.addEventListener(
        'loadedmetadata',
        () => {
          audio.currentTime = seekSec;
        },
        { once: true },
      );
    }
    title.focus();
  }

  const GROUPS: [Category, string][] = [
    ['action', 'Action items'],
    ['decision', 'Decisions'],
    ['deadline', 'Deadlines and dates'],
    ['scope', 'Scope'],
    ['question', 'Questions asked'],
  ];
  const jump = (sec: number) => {
    // Without this a click on a line would seem to do nothing.
    if (audio.hidden) {
      actionStatus.textContent =
        'The audio for this call is missing, so it cannot be played.';
      return;
    }
    audio.currentTime = sec;
    void audio.play().catch(() => undefined);
  };
  const showAnalysis = (
    items: AnalysisItem[],
    intro: string,
    summary: { text: string; line: CaptionLine }[] = [],
  ) => {
    analysisBox.replaceChildren();
    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = intro;
    analysisBox.append(note);
    if (summary.length) {
      const h = document.createElement('h3');
      h.textContent = 'Summary';
      const ul = document.createElement('ul');
      ul.className = 'calls';
      for (const s of summary) {
        const li = itemButton(
          `${s.text} (${formatElapsed(Math.floor(s.line.startSec))})`,
          () => jump(s.line.startSec),
        );
        ul.append(li);
      }
      analysisBox.append(h, ul);
    }
    for (const [category, heading] of GROUPS) {
      const group = items.filter((i) => i.category === category);
      if (!group.length) continue;
      const h = document.createElement('h3');
      h.textContent = heading;
      const ul = document.createElement('ul');
      ul.className = 'calls';
      for (const i of group) {
        const li = itemButton(
          `${formatElapsed(Math.floor(i.line.startSec))}  ${i.line.text}`,
          () => jump(i.line.startSec),
        );
        const meta = document.createElement('span');
        meta.className = 'meta';
        meta.textContent = ` Who: ${i.owner ?? 'not said'} · When: ${i.when ?? 'not said'}`;
        li.append(meta);
        ul.append(li);
      }
      analysisBox.append(h, ul);
    }
    analysisBox.hidden = false;
    const count = items.length + summary.length;
    actionStatus.textContent = count
      ? `${count} ${count === 1 ? 'item' : 'items'} listed below.`
      : 'Nothing found.';
  };
  const summaryUi = summaryBridge
    ? setupLocalSummaryUi(summaryBridge, (points, intro) =>
        showAnalysis([], intro, points),
      )
    : null;
  byId('analyse-call').addEventListener('click', () => {
    const items = analyse(openedLines);
    showAnalysis(
      items,
      items.length
        ? 'Found by matching phrases in the transcript, on this PC. Each item is the exact line from the call; click one to hear it. It can miss things, and it never fills in an owner or date the words do not say.'
        : 'Nothing found. No task, decision, date or question phrases came up in this transcript.',
    );
  });
  const cloudButton = byId<HTMLButtonElement>('analyse-cloud');
  // Paid for, so kept while the app is open and shown when its call is.
  const cloudDone = new Map<string, CloudResult>();
  const showCloud = (data: CloudResult) =>
    showAnalysis(
      data.items,
      'Made by your own AI account from the written transcript. Every item cites a real line of the call (click to hear it); owners and dates are kept only when the words say them. The AI can still misjudge: check anything important.',
      data.summary,
    );
  cloudButton.addEventListener('click', async () => {
    const id = openedId;
    if (!id || !analysisBridge) return;
    cloudButton.disabled = true;
    actionStatus.textContent =
      'Sending the written transcript to your AI account…';
    const answer = await analysisBridge.run(id);
    cloudButton.disabled = false;
    if (answer.result === 'ok' && answer.data) cloudDone.set(id, answer.data);
    // Another call is open by now: say and show nothing about this one there.
    if (openedId !== id) return;
    actionStatus.textContent = '';
    if (answer.result === 'ok' && answer.data) {
      showCloud(answer.data);
      return;
    }
    actionStatus.textContent =
      CLOUD_PROBLEMS[answer.result] ?? CLOUD_PROBLEMS.failed;
  });
  const refreshCloud = async () => {
    const s = await analysisBridge?.status();
    cloudButton.hidden = !s?.enabled;
  };

  const exportAs = (format: 'srt' | 'vtt' | 'txt' | 'md') => async () => {
    if (!openedId) return;
    const result = await bridge.exportCall(openedId, format);
    actionStatus.textContent =
      result === 'saved'
        ? 'Saved.'
        : result === 'cancelled'
          ? ''
          : 'The file could not be saved. Pick another folder and try again.';
  };
  byId('copy-call').addEventListener('click', async () => {
    if (!openedId) return;
    const result = await bridge.copyCall(openedId);
    actionStatus.textContent =
      result === 'copied'
        ? 'Transcript copied. Paste it where you need it.'
        : 'The transcript could not be copied.';
  });
  byId('export-srt').addEventListener('click', exportAs('srt'));
  byId('export-txt').addEventListener('click', exportAs('txt'));
  byId('export-vtt').addEventListener('click', exportAs('vtt'));
  byId('export-md').addEventListener('click', exportAs('md'));

  byId('delete-call').addEventListener('click', async () => {
    if (!openedId) return;
    const result = await bridge.deleteCall(openedId);
    if (result === 'cancelled') return;
    if (result !== 'deleted') {
      actionStatus.textContent =
        result === 'recording'
          ? 'This call is still being recorded. Stop recording first.'
          : 'The call could not be deleted. Close anything using its files and try again.';
      return;
    }
    audio.pause();
    view.hidden = true;
    openedId = null;
    results.replaceChildren();
    await reload();
    status.textContent = 'The call was deleted. ' + status.textContent;
    input.focus();
  });

  byId('close-call').addEventListener('click', () => {
    audio.pause();
    view.hidden = true;
    syncLists();
    // A reload replaces the rows, so the one the call was opened from may be gone.
    (openedFrom?.isConnected ? openedFrom : input).focus();
  });

  let searches = 0;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    const search = ++searches;
    results.replaceChildren();
    if (!query) {
      syncLists();
      status.textContent = 'Type a word or phrase to search.';
      return;
    }
    const hits = await bridge.search(query);
    if (search !== searches) return;
    results.replaceChildren();
    status.textContent = hits.length
      ? `${hits.length} ${hits.length === 1 ? 'match' : 'matches'} for "${query}".`
      : `Nothing found for "${query}".`;
    for (const h of hits) {
      results.append(
        itemButton(
          `${when(h.startedAt)} at ${formatElapsed(Math.floor(h.line.startSec))}: ${h.line.text}`,
          (b) => void open(h.callId, when(h.startedAt), b, h.line.startSec),
        ),
      );
    }
    syncLists();
  });

  more.addEventListener('click', () => void showMore());
  await showMore();
  return { reload };
}
