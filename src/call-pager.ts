// The past-calls list, a page at a time, and reloaded when a call is saved or
// deleted. No screen code: the caller says how to clear and add rows.

export class CallPager<C> {
  shown = 0;
  total = 0;
  // Loads run one after another, so two at once cannot add the same rows twice.
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private fetch: (
      offset: number,
    ) => Promise<{ calls: C[]; total: number } | null>,
    private view: { clear: () => void; append: (call: C) => void },
  ) {}

  get hasMore() {
    return this.shown < this.total;
  }

  more(): Promise<boolean> {
    return this.load(false);
  }

  reload(): Promise<boolean> {
    return this.load(true);
  }

  private load(fromTop: boolean): Promise<boolean> {
    const run = this.queue.then(async () => {
      const page = await this.fetch(fromTop ? 0 : this.shown);
      if (!page) return false;
      // Cleared only once the new page is in hand, so a failure loses nothing.
      if (fromTop) {
        this.view.clear();
        this.shown = 0;
      }
      this.total = page.total;
      this.shown += page.calls.length;
      page.calls.forEach((c) => this.view.append(c));
      return true;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
