import { useCallback, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import { api, apiErrorMessage, apiErrorStatus, apiFieldErrors, type ApiEnvelope } from '@/Lib/api';
import { notify } from '@/Lib/notify';

/**
 * An admin form that writes through the JSON API instead of an Inertia visit.
 *
 * It keeps the shape of Inertia's `useForm` that the admin pages use (`data`,
 * `setData`, `errors`, `processing`, `post`, `put`, `delete`, `reset`,
 * `clearErrors`), so a page changes its import and little else. A submit:
 *
 *   - sends JSON, or multipart `FormData` when a field holds a `File`;
 *   - on 422 puts the field messages in `errors`, and on any other failure
 *     shows the API's Arabic message as a toast;
 *   - on success shows `meta.message`, reloads the page's Inertia props so the
 *     lists reflect the write, and runs `onSuccess` with what was written.
 */

type FormValue = string | number | boolean | null | undefined | File | FormValue[] | { [key: string]: FormValue };
type FormData_ = Record<string, FormValue>;

export interface SubmitOptions<R> {
  onSuccess?: (written: R) => void;
  /** For adminWrite(): receive a 422's field messages instead of a toast. */
  onFieldErrors?: (errors: Record<string, string>) => void;
  /** Inertia props to reload after a write; all of them by default. */
  only?: string[];
}

function hasFile(value: FormValue): boolean {
  if (value instanceof File) return true;
  if (Array.isArray(value)) return value.some(hasFile);
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasFile);
  return false;
}

/** The multipart encoding Laravel reads: nested keys as `a[b]`, booleans as 1/0, nulls as empty. */
export function toFormData(data: FormData_): FormData {
  const form = new FormData();

  const append = (key: string, value: FormValue) => {
    if (value === undefined) return;
    if (value instanceof File) form.append(key, value);
    else if (Array.isArray(value)) value.forEach((item, i) => append(`${key}[${i}]`, item));
    else if (value !== null && typeof value === 'object') Object.entries(value).forEach(([k, v]) => append(`${key}[${k}]`, v));
    else if (typeof value === 'boolean') form.append(key, value ? '1' : '0');
    else form.append(key, value === null ? '' : String(value));
  };

  Object.entries(data).forEach(([key, value]) => append(key, value));

  return form;
}

export function useJsonForm<T extends FormData_>(initial: T) {
  const initialRef = useRef(initial);
  const [data, setDataState] = useState<T>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof T & string, string>> & Record<string, string | undefined>>({});
  const [processing, setProcessing] = useState(false);

  const setData = useCallback(<K extends keyof T>(keyOrData: K | T, value?: T[K]) => {
    setDataState((current) => (typeof keyOrData === 'object' ? keyOrData : { ...current, [keyOrData]: value }));
  }, []);

  const submit = useCallback(
    async <R = unknown>(method: 'post' | 'put' | 'delete', url: string, options: SubmitOptions<R> = {}) => {
      setProcessing(true);
      setErrors({});

      try {
        // PHP parses a multipart body only on POST, so a PUT carrying a file is
        // sent as POST with Laravel's `_method` override.
        const multipart = method !== 'delete' && hasFile(data);
        const body = method === 'delete' ? undefined : multipart ? toFormData(method === 'put' ? { ...data, _method: 'PUT' } : data) : data;
        const verb = multipart && method === 'put' ? 'post' : method;
        const res = await api[verb]<ApiEnvelope<R, Record<string, never>, { message?: string }>>(url, body);

        if (res?.meta?.message) notify.success(res.meta.message);
        router.reload(options.only ? { only: options.only } : {});
        options.onSuccess?.(res?.data as R);
      } catch (err) {
        if (apiErrorStatus(err) === 422) setErrors(apiFieldErrors(err) as typeof errors);
        else notify.error(apiErrorMessage(err));
      } finally {
        setProcessing(false);
      }
    },
    [data],
  );

  return {
    data,
    setData,
    errors,
    processing,
    post: <R = unknown>(url: string, options?: SubmitOptions<R>) => submit<R>('post', url, options),
    put: <R = unknown>(url: string, options?: SubmitOptions<R>) => submit<R>('put', url, options),
    delete: <R = unknown>(url: string, options?: SubmitOptions<R>) => submit<R>('delete', url, options),
    reset: () => setDataState(initialRef.current),
    clearErrors: () => setErrors({}),
  };
}

/**
 * A one-off admin write answered the same way: a delete button, or a dialog that
 * builds its own body (FormData) and shows its own field errors.
 */
export async function adminWrite<R = unknown>(method: 'post' | 'put' | 'patch' | 'delete', url: string, body?: unknown, options: SubmitOptions<R> = {}): Promise<boolean> {
  try {
    const res = await api[method]<ApiEnvelope<R, Record<string, never>, { message?: string }>>(url, body);
    if (res?.meta?.message) notify.success(res.meta.message);
    router.reload(options.only ? { only: options.only } : {});
    options.onSuccess?.(res?.data as R);

    return true;
  } catch (err) {
    if (options.onFieldErrors && apiErrorStatus(err) === 422) options.onFieldErrors(apiFieldErrors(err));
    else notify.error(apiErrorMessage(err));

    return false;
  }
}
