import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

describe('ErrorBoundary', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('renders children normally when no error has occurred', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary>
        <p>محتوى سليم</p>
      </ErrorBoundary>,
    );

    expect(html).toContain('محتوى سليم');
    expect(html).not.toContain('حدث خطأ غير متوقع');
  });

  it('transitions to error state via getDerivedStateFromError', () => {
    const error = new Error('boom');
    const state = ErrorBoundary.getDerivedStateFromError(error);

    expect(state).toEqual({ hasError: true, error });
  });

  it('renders Arabic RTL fallback UI with reload and home actions when in error state', () => {
    const instance = new ErrorBoundary({ children: <p>child</p> });
    instance.state = ErrorBoundary.getDerivedStateFromError(new Error('render crash'));

    const html = renderToStaticMarkup(<>{instance.render()}</>);

    expect(html).toContain('dir="rtl"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('حدث خطأ غير متوقع');
    expect(html).toContain('إعادة تحميل الصفحة');
    expect(html).toContain('العودة إلى الرئيسية');
    expect(html).toContain('href="/"');
  });

  it('reports caught errors to window.Sentry.captureException when available', () => {
    const captureException = vi.fn();
    const reportError = vi.fn();
    (globalThis as { window?: unknown }).window = {
      Sentry: { captureException },
      reportError,
    };

    const instance = new ErrorBoundary({ children: null });
    const error = new Error('sentry test');
    instance.componentDidCatch(error, { componentStack: '\n    in Broken' });

    expect(captureException).toHaveBeenCalledWith(error, {
      extra: { componentStack: '\n    in Broken' },
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('falls back to window.reportError when Sentry is unavailable', () => {
    const reportError = vi.fn();
    (globalThis as { window?: unknown }).window = { reportError };

    const instance = new ErrorBoundary({ children: null });
    const error = new Error('reportError test');
    instance.componentDidCatch(error, { componentStack: '' });

    expect(reportError).toHaveBeenCalledWith(error);
  });

  it('resets error state when resetKey changes', () => {
    const instance = new ErrorBoundary({ children: null, resetKey: '/a' });
    instance.state = { hasError: true, error: new Error('old') };
    const setState = vi.fn();
    instance.setState = setState;

    instance.componentDidUpdate({ children: null, resetKey: '/b' });

    expect(setState).toHaveBeenCalledWith({ hasError: false, error: null });
  });
});
