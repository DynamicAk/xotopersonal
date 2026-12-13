// Demo persistence in this browser only. The backend replaces it.
export function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(`xoto.${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown) {
  window.localStorage.setItem(`xoto.${key}`, JSON.stringify(value));
}

export function remove(key: string) {
  window.localStorage.removeItem(`xoto.${key}`);
}

/** The same, for what should last only as long as the tab. */
export function readTab<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(`xoto.${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeTab(key: string, value: unknown) {
  window.sessionStorage.setItem(`xoto.${key}`, JSON.stringify(value));
}

export function removeTab(key: string) {
  window.sessionStorage.removeItem(`xoto.${key}`);
}
