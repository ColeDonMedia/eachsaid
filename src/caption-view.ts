// Draws the caption board into the page. Text is set with textContent only,
// never as HTML, because captions are whatever the other side said.
import type { CaptionBoard, CaptionLine } from './caption-board';
import { formatElapsed } from './format-time';

const SHOWN_LINES = 100; // older lines stay in the board, not in the page

export function showCaptions(
  board: CaptionBoard,
  list: HTMLOListElement,
  empty: HTMLElement,
): () => void {
  const row = (line: CaptionLine, live: boolean) => {
    const item = document.createElement('li');
    item.className = `line ${line.side}${live ? ' live' : ''}`;
    item.dataset.end = line.endSec.toFixed(2); // lets a check measure the caption delay
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = line.side === 'you' ? 'You' : 'Others';
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = formatElapsed(Math.floor(line.startSec));
    const said = document.createElement('span');
    said.className = 'said';
    said.textContent = line.text;
    item.append(who, when, said);
    return item;
  };

  let queued = false;
  const draw = () => {
    queued = false;
    // Follow the newest line only if the reader has not scrolled up.
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    const rows = board.lines.slice(-SHOWN_LINES).map((l) => row(l, false));
    for (const side of ['others', 'you'] as const) {
      const partial = board.partials[side];
      if (partial) rows.push(row(partial, true));
    }
    list.replaceChildren(...rows);
    empty.hidden = rows.length > 0;
    if (atEnd) list.scrollTop = list.scrollHeight;
  };
  // Many small updates per second are drawn once per frame.
  board.onChange = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };
  return draw;
}
