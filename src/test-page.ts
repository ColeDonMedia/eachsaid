// A very small stand-in for the page, so screen code can be tested without a
// browser. Imported by tests only.
import { vi } from 'vitest';

export class El {
  textContent = '';
  value = '';
  className = '';
  type = '';
  id = '';
  htmlFor = '';
  autocomplete = '';
  maxLength = 0;
  hidden = false;
  disabled = false;
  checked = false;
  isConnected = true;
  dataset: Record<string, string> = {};
  children: El[] = [];
  parentElement: El | null = null;
  classList = { toggle: () => {}, add: () => {}, remove: () => {} };
  private listeners: Record<string, ((e: unknown) => unknown)[]> = {};
  tag: string;
  constructor(tag = 'div') {
    this.tag = tag;
  }
  get childElementCount() {
    return this.children.length;
  }
  append(...items: El[]) {
    for (const c of items) {
      c.parentElement = this;
      this.children.push(c);
    }
  }
  replaceChildren(...items: El[]) {
    this.children = [];
    this.append(...items);
  }
  querySelectorAll(tag: string): El[] {
    return this.children.flatMap((c) => [
      ...(c.tag === tag ? [c] : []),
      ...c.querySelectorAll(tag),
    ]);
  }
  querySelector(tag: string): El {
    return this.querySelectorAll(tag)[0] ?? new El(tag);
  }
  contains(other: unknown): boolean {
    return this.children.some((c) => c === other || c.contains(other));
  }
  addEventListener(name: string, run: (e: unknown) => unknown) {
    (this.listeners[name] ??= []).push(run);
  }
  // Runs the listeners; the promise settles when they have all finished.
  fire(name: string) {
    const event = { preventDefault: () => {} };
    return Promise.all((this.listeners[name] ?? []).map((l) => l(event)));
  }
  click() {
    return this.fire('click');
  }
  requestSubmit() {
    void this.fire('submit');
  }
  focus() {}
  remove() {}
  setAttribute() {}
  removeAttribute() {}
  pause() {}
  async play() {}
}

export function stubPage(): (id: string) => El {
  const page = new Map<string, El>();
  const byId = (id: string) => {
    let el = page.get(id);
    if (!el) page.set(id, (el = new El()));
    return el;
  };
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', {
    getElementById: byId,
    createElement: (tag: string) => new El(tag),
    activeElement: null,
    body: new El(),
    title: '',
    addEventListener: () => {},
    dispatchEvent: () => true,
  });
  return byId;
}

// A promise the test settles when it chooses.
export function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

export const settle = () => new Promise((r) => setTimeout(r, 0));
