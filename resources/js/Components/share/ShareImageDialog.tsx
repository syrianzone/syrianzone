import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Copy, Download, Loader2, Moon, RefreshCw, Share2, Sun } from 'lucide-react';
import { XIcon } from '@/Components/Icons/XIcon';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import { notify } from '@/Lib/notify';
import { trackEvent } from '@/Lib/analyticsConsent';
import { getThemeById, useThemeId } from '@/Lib/theme';
import { isShareCancelled, postOnXUrl, useCanShare } from '@/Lib/webShare';
import type { ElementPngOptions } from '@/Lib/exportElementAsPng';

export type ShareThemeChoice = 'nili' | 'nili-night';
export type ShareFormatChoice = 'story' | 'square';
export type ShareCardStatus = 'loading' | 'ready' | 'error';

export interface ShareImageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  filename: string;
  shareTitle?: string;
  shareText?: string;
  /** Show the light / dark toggle; off for a picture that has one look. */
  allowThemeToggle?: boolean;
  /** Offer a post on X with `shareText`. X can't be handed a picture, so it is copied to paste there; without it the post shows the preview card of the link in the text. */
  allowPostOnX?: boolean;
  /** Show the 9:16 قصة / 1:1 منشور toggle. */
  allowFormatToggle?: boolean;
  defaultFormat?: ShareFormatChoice;
  /** Optional export options forwarded to `exportElementAsPng`. */
  exportOptions?: ElementPngOptions;
  /** Async readiness state for `renderCard` (defaults to `'ready'`). Export stays disabled until `'ready'`. */
  cardStatus?: ShareCardStatus;
  /** Optional message announced in a polite status region for `cardStatus` transitions. */
  cardStatusMessage?: string;
  /** Optional retry handler shown when `cardStatus === 'error'`. */
  onRetryCard?: () => void;
  /** Optional token that invalidates the cached PNG whenever asynchronous card content changes. */
  cardRevision?: string | number;
  /** DOM-based share card renderer. */
  renderCard?: (ctx: {
    themeId: ShareThemeChoice;
    format: ShareFormatChoice;
    cardRef: React.Ref<HTMLDivElement>;
  }) => React.ReactNode;
  /** Canvas/blob-based share image producer (e.g. TierBoard, Alignment). */
  renderImage?: (ctx: {
    themeId: ShareThemeChoice;
    format: ShareFormatChoice;
  }) => Promise<File>;
  /** Optional extra actions (e.g. SVG download). */
  extraActions?: React.ReactNode;
  /** Max display width of the preview container in CSS pixels (default 360). */
  previewMaxWidth?: number;
  /** Optional module slug for analytics (falls back to a sanitized stem from `filename`). */
  analyticsModule?: string;
}

function moduleFromFilename(filename: string): string {
  const stem = filename
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return stem.slice(0, 40) || 'share';
}

const subscribeNoop = () => () => {};
const hasClipboardImageWrite = () =>
  typeof navigator !== 'undefined' &&
  typeof navigator.clipboard?.write === 'function' &&
  typeof ClipboardItem !== 'undefined';
const useCanCopyImage = () => useSyncExternalStore(subscribeNoop, hasClipboardImageWrite, () => false);

function defaultMadarChoice(activeThemeId: string): ShareThemeChoice {
  return getThemeById(activeThemeId)?.isDark ? 'nili-night' : 'nili';
}

export default function ShareImageDialog({
  open,
  onOpenChange,
  title = 'مشاركة الصورة',
  description = 'معاينة البطاقة الجاهزة للمشاركة والتنزيل.',
  filename,
  shareTitle,
  shareText,
  allowThemeToggle = true,
  allowPostOnX = false,
  allowFormatToggle = false,
  defaultFormat = 'story',
  exportOptions,
  cardStatus = 'ready',
  cardStatusMessage,
  onRetryCard,
  cardRevision,
  renderCard,
  renderImage,
  extraActions,
  previewMaxWidth = 360,
  analyticsModule,
}: ShareImageDialogProps) {
  const activeThemeId = useThemeId();
  const resolvedModule = analyticsModule || moduleFromFilename(filename);
  const wasOpenRef = useRef(false);
  const [themeId, setThemeId] = useState<ShareThemeChoice>(() => defaultMadarChoice(activeThemeId));
  const [format, setFormat] = useState<ShareFormatChoice>(defaultFormat);
  const [busy, setBusy] = useState<'share' | 'download' | 'copy' | 'x' | null>(null);
  const [preparedFile, setPreparedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [cardNode, setCardNode] = useState<HTMLDivElement | null>(null);
  const cardRef = useCallback((node: HTMLDivElement | null) => {
    setCardNode(node);
  }, []);
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);
  const generation = useRef(0);
  const exporting = useRef(false);
  const cardPending = Boolean(renderCard) && (cardNode === null || cardStatus !== 'ready');
  const actionsDisabled = busy !== null || previewLoading || cardPending;

  const supportsShare = useCanShare(() => ({ files: [new File([], filename, { type: 'image/png' })] }));
  const supportsCopy = useCanCopyImage();

  // Sync theme choice to active page theme each time the dialog opens.
  useEffect(() => {
    if (open) {
      const nextTheme = defaultMadarChoice(activeThemeId);
      setThemeId(nextTheme);
      setFormat(defaultFormat);
      if (!wasOpenRef.current) {
        trackEvent('share_image_action', {
          action: 'open',
          module: resolvedModule,
          format: defaultFormat,
          theme_id: nextTheme,
        });
      }
    }
    wasOpenRef.current = open;
  }, [open, activeThemeId, defaultFormat, resolvedModule]);

  // Reset cached PNG file whenever dialog state, theme, format, or async card readiness changes.
  useEffect(() => {
    setPreparedFile(null);
    setBusy(null);
    exporting.current = false;
    generation.current += 1;
    return () => {
      generation.current += 1;
    };
  }, [open, themeId, format, filename, cardStatus, cardRevision]);

  // For canvas/blob-based renderers, generate the preview image when opened or toggled.
  useEffect(() => {
    if (!open || !renderImage) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setPreviewLoading(true);
    renderImage({ themeId, format })
      .then((file) => {
        if (cancelled) return;
        setPreparedFile(file);
        objectUrl = URL.createObjectURL(file);
        setPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) notify.error('تعذّر تجهيز معاينة الصورة');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, renderImage, themeId, format]);

  // Scale DOM card preview cleanly to fit dialog width without clipping or empty vertical gap.
  useEffect(() => {
    if (!open || !renderCard || !cardNode) return;
    const updateScale = () => {
      const wrap = previewWrapRef.current;
      if (!wrap || !cardNode) return;
      const innerWidth = Math.max(wrap.clientWidth - 24, 0);
      const available = Math.min(innerWidth || wrap.clientWidth, previewMaxWidth);
      const naturalWidth = cardNode.offsetWidth || available;
      const naturalHeight = cardNode.offsetHeight || 0;
      const nextScale = naturalWidth > 0 ? Math.min(1, available / naturalWidth) : 1;
      setScale(nextScale);
      setScaledHeight(naturalHeight > 0 ? Math.round(naturalHeight * nextScale) : null);
    };
    const id = requestAnimationFrame(updateScale);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null;
    if (observer) observer.observe(cardNode);
    if (observer && previewWrapRef.current) observer.observe(previewWrapRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      cancelAnimationFrame(id);
      observer?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [open, renderCard, cardNode, themeId, format, previewMaxWidth]);

  const produceFile = async (expectedGeneration: number): Promise<File | null> => {
    if (preparedFile) return preparedFile;
    if (renderImage) {
      const file = await renderImage({ themeId, format });
      if (generation.current !== expectedGeneration) return null;
      setPreparedFile(file);
      return file;
    }
    if (!cardNode || cardStatus !== 'ready') {
      notify.info('البطاقة قيد التجهيز، حاول مجدداً بعد لحظة.');
      return null;
    }
    // html2canvas measures the live bounding box, so capturing a scaled preview
    // (`transform: scale(...)`) squishes text and clips the right edge. When
    // scaled down, clone the card into an unscaled off-dialog host for capture.
    let host: HTMLDivElement | null = null;
    try {
      let target: HTMLElement = cardNode;
      if (scale < 1) {
        host = document.createElement('div');
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:absolute;top:0;left:0;z-index:-9999;pointer-events:none;';
        const clone = cardNode.cloneNode(true) as HTMLElement;
        clone.removeAttribute('id');
        host.appendChild(clone);
        document.body.appendChild(host);
        target = clone;
      }
      const { renderElementAsPngFile } = await import('@/Lib/exportElementAsPng');
      const file = await renderElementAsPngFile(target, filename, exportOptions);
      if (generation.current !== expectedGeneration) return null;
      setPreparedFile(file);
      return file;
    } finally {
      host?.remove();
    }
  };

  const runAction = async (action: 'share' | 'download' | 'copy' | 'x') => {
    if (exporting.current) return;
    exporting.current = true;
    const current = generation.current;
    const isCurrent = () => current === generation.current;
    setBusy(action);
    try {
      const file = await produceFile(current);
      if (!file || !isCurrent()) return;

      if (action === 'download') {
        const { exportElementAsPng } = await import('@/Lib/exportElementAsPng');
        await exportElementAsPng(file, file.name || filename);
        trackEvent('share_image_action', {
          action: 'download',
          module: resolvedModule,
          format,
          theme_id: themeId,
        });
        notify.success('حُفظت الصورة');
      } else if (action === 'copy') {
        const { copyElementAsPng } = await import('@/Lib/exportElementAsPng');
        const copied = await copyElementAsPng(file);
        if (copied) {
          trackEvent('share_image_action', {
            action: 'copy',
            module: resolvedModule,
            format,
            theme_id: themeId,
          });
          notify.copy('نُسخت الصورة إلى الحافظة');
        } else {
          notify.error('المتصفح لا يدعم نسخ الصور');
        }
      } else if (action === 'x') {
        const { copyElementAsPng, exportElementAsPng } = await import('@/Lib/exportElementAsPng');
        if (!isCurrent()) return;
        const copied = await copyElementAsPng(file).catch(() => false);
        if (!isCurrent()) return;
        if (!copied) await exportElementAsPng(file, file.name || filename);
        const url = postOnXUrl(shareText ?? '');
        const post = window.open(url, '_blank');
        // Safari may block a window that opens after the picture was copied.
        if (post) post.opener = null;
        else window.location.assign(url);
        trackEvent('share_image_action', { action: 'post_x', module: resolvedModule, format, theme_id: themeId });
        notify.success(copied ? 'نُسخت الصورة. الصقها في منشورك على X' : 'حُفظت الصورة. أرفقها بمنشورك على X');
      } else {
        try {
          await navigator.share({
            files: [file],
            ...(shareTitle ? { title: shareTitle } : {}),
            ...(shareText ? { text: shareText } : {}),
          });
          trackEvent('share_image_action', {
            action: 'web_share',
            module: resolvedModule,
            format,
            theme_id: themeId,
          });
        } catch (error) {
          if (!preparedFile && error instanceof DOMException && error.name === 'NotAllowedError') return;
          throw error;
        }
      }
    } catch (error) {
      if (isCurrent() && !isShareCancelled(error)) {
        const msg =
          action === 'share'
            ? 'تعذّرت مشاركة الصورة'
            : action === 'copy'
              ? 'تعذّر نسخ الصورة'
              : action === 'x'
                ? 'تعذّر فتح X'
                : 'تعذّر تنزيل الصورة';
        notify.error(msg);
      }
    } finally {
      if (isCurrent()) {
        exporting.current = false;
        setBusy(null);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {/* Controls: Madar Light/Dark + optional 9:16 / 1:1 format */}
        <div className="flex flex-wrap items-center justify-between gap-2 empty:hidden">
          {allowThemeToggle && <div
            role="group"
            aria-label="مظهر البطاقة"
            className="inline-flex items-center rounded-lg border border-border bg-muted p-1"
          >
            <button
              type="button"
              aria-pressed={themeId === 'nili'}
              onClick={() => setThemeId('nili')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                themeId === 'nili'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              نيلي
            </button>
            <button
              type="button"
              aria-pressed={themeId === 'nili-night'}
              onClick={() => setThemeId('nili-night')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                themeId === 'nili-night'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              ليل نيلي
            </button>
          </div>}

          {allowFormatToggle && (
            <div
              role="group"
              aria-label="أبعاد البطاقة"
              className="inline-flex items-center rounded-lg border border-border bg-muted p-1"
            >
              <button
                type="button"
                aria-pressed={format === 'story'}
                onClick={() => setFormat('story')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                  format === 'story'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span dir="ltr">9:16</span> قصة
              </button>
              <button
                type="button"
                aria-pressed={format === 'square'}
                onClick={() => setFormat('square')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                  format === 'square'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span dir="ltr">1:1</span> منشور
              </button>
            </div>
          )}
        </div>

        {/* Live scaled preview */}
        <div
          ref={previewWrapRef}
          className="flex w-full min-w-0 items-center justify-center overflow-clip rounded-xl border border-border bg-muted/40 p-3"
        >
          {renderCard ? (
            <div
              className="flex w-full items-start justify-center overflow-hidden"
              style={scaledHeight ? { height: scaledHeight } : undefined}
            >
              <div
                className="shrink-0 overflow-hidden rounded-xl shadow-lg"
                style={{
                  transform: scale < 1 ? `scale(${scale})` : undefined,
                  transformOrigin: 'top center',
                }}
              >
                {renderCard({ themeId, format, cardRef })}
              </div>
            </div>
          ) : previewLoading ? (
            <div className="flex h-60 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>جارٍ تجهيز المعاينة…</span>
            </div>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt={title}
              className="max-h-[55dvh] w-auto max-w-full rounded-lg shadow-md"
            />
          ) : null}
        </div>

        {renderCard && (cardStatus !== 'ready' || cardStatusMessage !== undefined) && (
          <div
            role="status"
            aria-live="polite"
            className={
              cardStatus === 'ready'
                ? 'sr-only'
                : 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs'
            }
          >
            <span
              className={
                cardStatus === 'error'
                  ? 'font-medium text-destructive'
                  : 'inline-flex items-center gap-1.5 text-muted-foreground'
              }
            >
              {cardStatus === 'loading' && (
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
              )}
              {cardStatusMessage ??
                (cardStatus === 'error'
                  ? 'تعذّر تجهيز محتوى البطاقة.'
                  : cardStatus === 'loading'
                    ? 'جارٍ تجهيز البطاقة…'
                    : '')}
            </span>
            {cardStatus === 'error' && onRetryCard && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetryCard}
                className="h-7 gap-1.5 px-2.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                إعادة المحاولة
              </Button>
            )}
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2 sm:justify-start">
          {supportsShare && (
            <Button
              type="button"
              onClick={() => runAction('share')}
              disabled={actionsDisabled}
              aria-busy={busy === 'share'}
              className="gap-2"
            >
              {busy === 'share' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Share2 className="h-4 w-4" aria-hidden="true" />
              )}
              مشاركة الصورة
            </Button>
          )}
          {allowPostOnX && (
            <Button
              type="button"
              variant={supportsShare ? 'outline' : 'default'}
              onClick={() => runAction('x')}
              disabled={actionsDisabled}
              aria-busy={busy === 'x'}
              className="gap-2"
            >
              {busy === 'x' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <XIcon className="h-4 w-4" />
              )}
              انشر على X
            </Button>
          )}
          <Button
            type="button"
            variant={supportsShare || allowPostOnX ? 'outline' : 'default'}
            onClick={() => runAction('download')}
            disabled={actionsDisabled}
            aria-busy={busy === 'download'}
            className="gap-2"
          >
            {busy === 'download' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            تنزيل الصورة (PNG)
          </Button>
          {supportsCopy && (
            <Button
              type="button"
              variant="outline"
              onClick={() => runAction('copy')}
              disabled={actionsDisabled}
              aria-busy={busy === 'copy'}
              className="gap-2"
            >
              {busy === 'copy' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              نسخ الصورة
            </Button>
          )}
          {extraActions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
