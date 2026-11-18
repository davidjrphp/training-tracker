import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads data with a promise-returning function and re-runs when deps change.
 * Returns { data, loading, error, reload, setData }.
 */
export function useApi(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const counter = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);

  const reload = useCallback(
    async ({ silent = false } = {}) => {
      const ticket = ++counter.current;

      if (!silent) {
        setState((current) => ({ ...current, loading: true, error: null }));
      }

      try {
        const response = await run();

        if (ticket === counter.current) {
          setState({ data: response?.data ?? response, loading: false, error: null });
        }
      } catch (error) {
        if (ticket === counter.current) {
          setState((current) => ({ ...current, loading: false, error }));
        }
      }
    },
    [run]
  );

  useEffect(() => {
    reload();
  }, [reload]);

  const setData = useCallback((updater) => {
    setState((current) => ({ ...current, data: typeof updater === 'function' ? updater(current.data) : updater }));
  }, []);

  return { ...state, reload, setData };
}

export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);

    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);

    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return online;
}

/** Field-level errors from an ApiError, or {} */
export function fieldErrors(error) {
  return error?.errors && typeof error.errors === 'object' ? error.errors : {};
}

/** Safe localStorage helpers (storage may be blocked or full). */
export const storage = {
  get(key, fallback = null) {
    try {
      const raw = window.localStorage.getItem(key);

      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
  remove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};
