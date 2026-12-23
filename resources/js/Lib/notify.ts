/**
 * One feedback language for the whole app.
 *
 * Every action outcome (success / error / info / copy) goes through here instead
 * of native alert(), bespoke toast divs or ad-hoc window.confirm. The Toaster
 * itself is lazy-mounted once in MainLayout on the first `notify.*` call so
 * `sonner` stays out of the initial entry bundle.
 *
 * Inline <Alert> stays for *contextual* messages (form errors, disclaimers);
 * toasts are for *outcomes*.
 */
const DEFAULT_DURATION = 3200;
// Errors and warnings usually ask the visitor to do something, so they stay up
// long enough to read twice (the toast also has a close button).
const ATTENTION_DURATION = 8000;

export type ToastKind = 'success' | 'error' | 'info' | 'warning' | 'message';

export interface PendingToast {
  kind: ToastKind;
  message: string;
  options?: Record<string, unknown>;
}

type ToastDispatcher = (item: PendingToast) => void;

let dispatcher: ToastDispatcher | null = null;
/** Queued before ToasterHost finishes lazy-loading; drained once it mounts. */
const queue: PendingToast[] = [];
const requestListeners = new Set<() => void>();

function enqueue(item: PendingToast): void {
  if (dispatcher) {
    dispatcher(item);
    return;
  }
  queue.push(item);
  requestListeners.forEach((fn) => fn());
}

export function onToastRequested(fn: () => void): () => void {
  requestListeners.add(fn);
  if (queue.length > 0) fn();
  return () => {
    requestListeners.delete(fn);
  };
}

export function registerToastDispatcher(fn: ToastDispatcher | null): void {
  dispatcher = fn;
  if (!fn) return;
  while (queue.length > 0) {
    const next = queue.shift();
    if (next) fn(next);
  }
}

export const notify = {
  success: (message: string, options?: Record<string, unknown>) =>
    enqueue({ kind: 'success', message, options: { duration: DEFAULT_DURATION, ...options } }),
  // The message is required: the fallback text and the copy confirmation are
  // product copy owned by `Lib/api` and `Lib/copy`, so they are not restated here.
  error: (message: string, options?: Record<string, unknown>) =>
    enqueue({ kind: 'error', message, options: { duration: ATTENTION_DURATION, ...options } }),
  info: (message: string, options?: Record<string, unknown>) =>
    enqueue({ kind: 'info', message, options: { duration: DEFAULT_DURATION, ...options } }),
  warning: (message: string, options?: Record<string, unknown>) =>
    enqueue({ kind: 'warning', message, options: { duration: ATTENTION_DURATION, ...options } }),
  message: (message: string, options?: Record<string, unknown>) =>
    enqueue({ kind: 'message', message, options: { duration: DEFAULT_DURATION, ...options } }),
  copy: (message: string) =>
    enqueue({ kind: 'success', message, options: { duration: DEFAULT_DURATION } }),
};

export type Notify = typeof notify;
