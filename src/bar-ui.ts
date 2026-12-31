// The page shown inside the floating subtitle bar window. It keeps its own
// caption board from the same messages as the main window, and the pinned
// question on top. Text is set with textContent only, never as HTML.
import { CaptionBoard, type CaptionMessage } from './caption-board';
import { newestWords, pickBarLines, pinText, QuietTimer } from './bar-lines';
import { PinState } from './pin-state';
import { captionTrouble } from './caption-trouble';
import type { CaptionsBridge } from './recorder-ui';

const SHOWN = 2;
const SHOWN_WITH_PIN = 1; // the pinned question takes the room of one line
const LINE_CHARS = 90;
const QUIET_MS = 6000;
const STEP = 20; // pixels per arrow key press

type BarBridge = {
  toggle: () => void;
  onPinNewest?: (cb: () => void) => void;
  getLook?: () => Promise<{ barSize: string; barTheme: string } | null>;
  onLook?: (cb: (look: { barSize: string; barTheme: string }) => void) => void;
  // Tells the main process which line was pinned, so the saved transcript marks it.
  reportPinned?: (line: { side: string; startSec: number }) => void;
  hover?: (over: boolean) => void;
  move?: (dx: number, dy: number) => void;
  moved?: () => void;
  place?: (where: 'top' | 'bottom') => void;
  onAnchor?: (cb: (anchor: 'top' | 'bottom') => void) => void;
  onShown?: (cb: () => void) => void;
};

const button = (label: string, name: string, onClick: () => void) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'bar-button';
  b.textContent = label;
  b.setAttribute('aria-label', name);
  b.addEventListener('click', onClick);
  return b;
};

export function startBar(
  captions: CaptionsBridge & { onReset: (cb: () => void) => void },
) {
  document.body.classList.add('bar');
  const root = document.getElementById('bar-root');
  if (!root) return;
  // The bar window has no main page, so the bar itself is its main landmark.
  root.setAttribute('role', 'main');
  root.setAttribute('aria-label', 'Captions');
  const bridge = (window as unknown as { subtitleBar?: BarBridge }).subtitleBar;
  const board = new CaptionBoard();
  const pin = new PinState();

  // Text size and colours from Settings (for low vision and for glare).
  const applyLook = (look: { barSize: string; barTheme: string } | null) => {
    if (!look) return;
    document.body.dataset.size = look.barSize;
    document.body.dataset.theme = look.barTheme;
  };
  void bridge?.getLook?.().then(applyLook);
  bridge?.onLook?.(applyLook);

  // The pinned question has its own region that screen readers announce when
  // it changes; the streaming caption lines below it are not announced.
  const pinHost = document.createElement('div');
  pinHost.setAttribute('aria-live', 'polite');
  const linesHost = document.createElement('div');
  const heading = document.createElement('h1');
  heading.className = 'visually-hidden';
  heading.textContent = 'Captions';
  // The dark box hugging the words; everything outside it lets clicks through.
  const box = document.createElement('div');
  box.className = 'cap-box';
  const note = document.createElement('p');
  note.className = 'bar-line cap-note';
  note.textContent =
    'Captions show here while you record. Point here to move or hide them.';
  const controls = document.createElement('div');
  controls.className = 'cap-controls';

  let dragFrom: { x: number; y: number } | null = null;
  const mover = button(
    'Move',
    'Move captions: drag, or use arrow keys',
    () => {},
  );
  mover.classList.add('cap-mover');
  mover.addEventListener('pointerdown', (e) => {
    mover.setPointerCapture(e.pointerId);
    dragFrom = { x: e.screenX, y: e.screenY };
  });
  mover.addEventListener('pointermove', (e) => {
    if (!dragFrom) return;
    bridge?.move?.(e.screenX - dragFrom.x, e.screenY - dragFrom.y);
    dragFrom = { x: e.screenX, y: e.screenY };
  });
  mover.addEventListener('lostpointercapture', () => {
    dragFrom = null;
    bridge?.moved?.();
  });
  mover.addEventListener('keydown', (e) => {
    const step = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    }[e.key];
    if (!step) return;
    e.preventDefault();
    bridge?.move?.(step[0], step[1]);
    bridge?.moved?.();
  });
  let atTop = false;
  const swap = button('Move to top', 'Move to top of the screen', () =>
    bridge?.place?.(atTop ? 'bottom' : 'top'),
  );
  bridge?.onAnchor?.((anchor) => {
    atTop = anchor === 'top';
    document.body.dataset.anchor = anchor;
    swap.textContent = atTop ? 'Move to bottom' : 'Move to top';
    swap.setAttribute('aria-label', `${swap.textContent} of the screen`);
  });
  const pinner = button('Pin', 'Pin the newest line', () =>
    pin.toggleNewest(board.lines),
  );
  controls.append(
    pinner,
    mover,
    swap,
    button('Hide', 'Hide captions', () => bridge?.toggle()),
  );
  // Said here too: during a call this bar is often all that is on screen.
  const trouble = document.createElement('p');
  trouble.className = 'bar-line cap-note';
  trouble.setAttribute('role', 'status');
  box.append(pinHost, linesHost, trouble, note, controls);
  root.replaceChildren(heading, box);

  // Clicks go through the words to the video. Only the buttons take them.
  let over = false;
  const setOver = (now: boolean) => {
    if (now === over || dragFrom) return;
    over = now;
    bridge?.hover?.(now);
  };
  document.addEventListener('mousemove', (e) =>
    setOver(
      !!(e.target as Element).closest('.cap-box:not(.empty) .cap-controls'),
    ),
  );
  document.documentElement.addEventListener('mouseleave', () => setOver(false));

  let quiet = true; // nothing said lately
  let noting = false;
  const frame = () => {
    note.hidden = !noting || linesHost.childElementCount > 0;
    box.classList.toggle(
      'empty',
      note.hidden &&
        !trouble.textContent &&
        !pin.pinned &&
        linesHost.childElementCount === 0,
    );
    if (box.classList.contains('empty')) setOver(false);
  };

  let pinShown = '';
  let pinLine = '';
  const drawPin = () => {
    const now = pin.pinned ? `${pin.pinned.manual}|${pin.pinned.text}` : '';
    if (now === pinShown) return;
    pinShown = now;
    // The same question with corrected words is not announced a second time.
    const line = pin.pinned ? `${pin.pinned.side}|${pin.pinned.startSec}` : '';
    pinHost.setAttribute('aria-live', line === pinLine ? 'off' : 'polite');
    pinLine = line;
    if (!pin.pinned) {
      pinHost.replaceChildren();
      return;
    }
    const pinned = document.createElement('div');
    pinned.className = 'bar-pin';
    const label = document.createElement('span');
    label.className = 'bar-pin-label';
    label.textContent = pin.pinned.manual ? 'Pinned' : 'Question';
    const said = document.createElement('span');
    said.className = 'bar-pin-text';
    said.textContent = ` ${pinText(pin.pinned)}`;
    pinned.append(label, said);
    pinHost.replaceChildren(pinned);
  };

  const draw = () => {
    drawPin();
    pinner.textContent = pin.pinned ? 'Unpin' : 'Pin';
    pinner.setAttribute(
      'aria-label',
      pin.pinned ? 'Unpin the pinned line' : 'Pin the newest line',
    );
    const max = pin.pinned ? SHOWN_WITH_PIN : SHOWN;
    const nodes: HTMLElement[] = [];
    const picked = quiet
      ? []
      : pickBarLines(board.lines, board.partials, max, pin.pinned);
    for (const l of picked.slice(-max)) {
      const p = document.createElement('p');
      p.className = `bar-line ${l.side}${l.live ? ' live' : ''}`;
      const who = document.createElement('span');
      who.className = 'bar-who';
      who.textContent = l.side === 'you' ? 'You' : 'Others';
      const said = document.createElement('span');
      said.textContent = ` ${newestWords(l.text, LINE_CHARS)}`;
      p.append(who, said);
      nodes.push(p);
    }
    linesHost.replaceChildren(...nodes);
    frame();
  };

  const silence = new QuietTimer(QUIET_MS, () => {
    quiet = true;
    noting = false;
    draw();
  });
  bridge?.onShown?.(() => {
    over = false; // the window lets clicks through again when it is shown
    noting = true;
    silence.heard();
    draw();
  });
  board.onChange = () => {
    quiet = false;
    noting = false;
    silence.heard();
    pin.update(board.lines);
    requestAnimationFrame(draw);
  };
  pin.onChange = () => {
    if (pin.pinned)
      bridge?.reportPinned?.({
        side: pin.pinned.side,
        startSec: pin.pinned.startSec,
      });
    requestAnimationFrame(draw);
  };
  captions.onError((error) => {
    trouble.textContent = captionTrouble(error);
    frame();
  });
  captions.onMessage((m: CaptionMessage) => {
    trouble.textContent = '';
    board.handle(m);
  });
  captions.onReset(() => {
    trouble.textContent = '';
    board.clear();
    pin.reset();
    quiet = true;
    draw();
  });
  // Ctrl+Alt+P works anywhere: unpins what is pinned, or pins the newest line.
  bridge?.onPinNewest?.(() => pin.toggleNewest(board.lines));
  draw();
  // Escape hides the bar when it has the keyboard (Ctrl+Alt+S works anywhere).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') bridge?.toggle();
  });
}
