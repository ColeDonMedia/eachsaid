// The on-PC summary part of the page: choosing the model file in Settings, and
// the summary buttons on a saved call. A summary takes minutes, so it carries
// on if the person leaves the call, and is shown when they come back to it. It
// is held only while the app is open. Text uses textContent only.
import type { Point } from './local-summary';

export type ModelStatus = {
  engine: boolean;
  modelName: string | null;
  modelFound: boolean;
  running: string | null;
  result?: string;
};

export type LocalSummaryBridge = {
  status: () => Promise<ModelStatus | null>;
  chooseModel: () => Promise<ModelStatus | null>;
  forgetModel: () => Promise<ModelStatus | null>;
  run: (
    id: string,
    mode: 'key' | 'all',
  ) => Promise<{ result: string; points?: Point[] }>;
  cancel: () => Promise<void>;
  onProgress: (
    cb: (p: { id: string; part: number; of: number }) => void,
  ) => void;
};

const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const PROBLEMS: Record<string, string> = {
  'no-model':
    'The model file could not be used. Choose it again in Settings, under Summaries on this PC.',
  recording:
    'Summaries wait while a call is being recorded. Try again after you stop.',
  busy: 'Another call is being summarised. Wait for it, or cancel it there.',
  cancelled: 'Summary cancelled.',
  empty: 'There is no transcript to summarise.',
  'no-key-lines':
    'No tasks, decisions, dates or questions were found, so there is nothing to summarise. You can still summarise the whole call.',
  unreadable: 'The model’s answer could not be read. Nothing is shown.',
  failed:
    'The summary did not work. The computer may be short of memory: close other programs and try again.',
};

const listeners: ((s: ModelStatus) => void)[] = [];

export async function startLocalSummarySettings(
  bridge: LocalSummaryBridge,
): Promise<void> {
  const name = byId<HTMLElement>('local-model-name');
  const forget = byId<HTMLButtonElement>('local-model-forget');
  const note = byId<HTMLElement>('local-model-status');
  const show = (s: ModelStatus) => {
    name.textContent = !s.modelName
      ? 'No model chosen.'
      : s.modelFound
        ? `Model: ${s.modelName}`
        : `The model file ${s.modelName} can no longer be found.`;
    forget.hidden = !s.modelName;
    for (const tell of listeners) tell(s);
  };
  const first = await bridge.status();
  if (!first) return;
  show(first);
  byId('local-model-choose').addEventListener('click', async () => {
    const answer = await bridge.chooseModel();
    if (!answer || answer.result === 'cancelled') return;
    note.textContent =
      answer.result === 'not-a-model'
        ? 'That file is not a model this app can read. Choose a .gguf model file.'
        : 'Saved. Open a saved call to summarise it.';
    show(answer);
  });
  forget.addEventListener('click', async () => {
    const answer = await bridge.forgetModel();
    if (!answer) return;
    note.textContent = 'Removed. The file itself was not deleted.';
    show(answer);
    byId('local-model-choose').focus();
  });
}

export function setupLocalSummaryUi(
  bridge: LocalSummaryBridge,
  showPoints: (points: Point[], intro: string) => void,
): {
  open: (id: string, hasLines: boolean) => void;
  // The call's words changed, so an earlier summary no longer fits them.
  forget: (id: string) => void;
} {
  const box = byId<HTMLElement>('local-summary');
  const key = byId<HTMLButtonElement>('summarise-key');
  const all = byId<HTMLButtonElement>('summarise-all');
  const cancel = byId<HTMLButtonElement>('summarise-cancel');
  const status = byId<HTMLElement>('summary-status');
  const done = new Map<string, { points: Point[]; intro: string }>();
  let openId: string | null = null;
  let running: string | null = null;
  let hasLines = false;
  let progress = '';
  // What happened to a summary that ended while its call was closed.
  const ended = new Map<string, string>();

  const refresh = () => {
    key.disabled = all.disabled = running !== null || !hasLines;
    cancel.hidden = running === null;
    status.textContent =
      running === null
        ? ''
        : running === openId
          ? progress
          : 'Another call is being summarised. “Cancel summary” stops that one.';
  };
  listeners.push((s) => (box.hidden = !(s.engine && s.modelFound)));
  bridge.onProgress(({ id, part, of }) => {
    if (id !== running) return;
    progress =
      of === 1
        ? 'Summarising on this PC. This takes a few minutes…'
        : `Summarising on this PC: part ${part} of ${of}…`;
    refresh();
  });

  const run = async (mode: 'key' | 'all') => {
    const id = openId;
    if (!id || running) return;
    running = id;
    ended.delete(id);
    progress = 'Starting the model…';
    refresh();
    cancel.focus();
    const answer = await bridge
      .run(id, mode)
      .catch(() => ({ result: 'failed', points: undefined }));
    const hadFocus = document.activeElement === cancel;
    running = null;
    refresh();
    if (hadFocus) (mode === 'key' ? key : all).focus();
    if (answer.result === 'ok' && answer.points?.length) {
      const intro = `Written by a model on this PC from ${
        mode === 'key'
          ? 'the key lines only, so it can leave things out'
          : 'the whole transcript'
      }. It can miss or misjudge things. Each point cites a line of the call: select it to hear it.`;
      done.set(id, { points: answer.points, intro });
      if (openId === id) {
        showPoints(answer.points, intro);
        status.textContent = 'Summary ready, shown below.';
      }
    } else {
      const message =
        answer.result === 'ok'
          ? 'The model found no points it could tie to a line of the call.'
          : (PROBLEMS[answer.result] ?? PROBLEMS.failed);
      if (openId === id) status.textContent = message;
      else ended.set(id, message);
    }
  };
  key.addEventListener('click', () => void run('key'));
  all.addEventListener('click', () => void run('all'));
  cancel.addEventListener('click', () => void bridge.cancel());

  return {
    forget: (id) => {
      done.delete(id);
      ended.delete(id);
    },
    open: (id, lines) => {
      openId = id;
      hasLines = lines;
      refresh();
      const earlier = done.get(id);
      if (earlier) showPoints(earlier.points, earlier.intro);
      const message = ended.get(id);
      if (message) status.textContent = message;
      void bridge.status().then((s) => {
        if (s) box.hidden = !(s.engine && s.modelFound);
      });
    },
  };
}
