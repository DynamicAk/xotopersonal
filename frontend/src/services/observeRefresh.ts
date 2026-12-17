// Coalesce bursts and retry failed reads without polling after a successful sync.
export function observeRefresh(load: () => Promise<void>, onError: (failure: unknown) => void) {
  let active = true;
  let pending = false;
  let dirty = false;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function run() {
    if (!active || pending || !dirty) return;
    pending = true;
    dirty = false;
    try {
      await load();
      attempts = 0;
    } catch (failure) {
      if (!active) return;
      onError(failure);
      if (attempts < 3) {
        dirty = true;
        timer = setTimeout(() => void run(), 2_000 * 2 ** attempts++);
        return;
      }
    } finally {
      pending = false;
    }
    if (dirty) schedule(50);
  }

  function schedule(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), delay);
  }

  return {
    refresh() {
      if (!active) return;
      if (!dirty && !pending) attempts = 0;
      dirty = true;
      if (!pending) schedule(50);
    },
    stop() {
      active = false;
      clearTimeout(timer);
    },
  };
}
