import { useState } from 'react';
import { GitMerge, Loader2, RefreshCw, SearchCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { api } from '@/Domain/places/api';
import type {
  PlaceAuditResult,
  PlaceMergeKeepDescription,
  PlaceMergeResult,
} from '@/Domain/places/types';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';

interface PlaceAuditMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMerged: () => void;
}

const VERDICT_LABELS: Record<string, string> = {
  duplicate: 'مكرر على الأرجح',
  check_coordinates: 'تحقق من الإحداثيات',
  same_name_different_place: 'نفس الاسم لمكان مختلف',
};

const AUDIT_KIND_LABELS: Record<string, string> = {
  duplicate_names: 'أسماء مكررة',
  nearby_similar: 'متقاربة ومتشابهة',
  latin_only_names: 'أسماء لاتينية فقط',
  thin: 'وصف قصير جداً',
  no_governorate: 'خارج حدود المحافظات',
};

export function PlaceAuditMergeDialog({
  open,
  onOpenChange,
  onMerged,
}: PlaceAuditMergeDialogProps) {
  const can = useCan();
  const canReview = can('places.review');
  const canMerge = can('places.edit') && can('places.delete');

  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<PlaceAuditResult | null>(null);

  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [keepDescription, setKeepDescription] = useState<PlaceMergeKeepDescription>('target');
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PlaceMergeResult | null>(null);

  const runAudit = async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await api.adminAuditPlaces({ limit: 30 });
      setAuditResult(res);
    } catch (e) {
      setAuditError(apiErrorMessage(e, 'تعذّر تشغيل تدقيق الأماكن'));
    } finally {
      setAuditLoading(false);
    }
  };

  const prefillMerge = (source: number, target: number) => {
    setSourceId(String(source));
    setTargetId(String(target));
    setPreview(null);
    setMergeError(null);
  };

  const runMerge = async (dryRun: boolean) => {
    const src = Number(sourceId.trim());
    const tgt = Number(targetId.trim());
    if (!Number.isInteger(src) || src < 1 || !Number.isInteger(tgt) || tgt < 1) {
      setMergeError('أدخل معرّفين رقميين صالحين للمكان المصدر والمكان الهدف.');
      return;
    }
    if (src === tgt) {
      setMergeError('لا يمكن دمج المكان مع نفسه.');
      return;
    }

    if (!dryRun) {
      const ok = await confirmDialog({
        title: `تأكيد دمج المكان #${src} في #${tgt}؟`,
        description:
          'سيُنقل محتوى المكان المصدر (الصور والحفظ والبلاغات المفتوحة) إلى المكان الهدف، ويُحال رابطه القديم بتحويل 301 دائم.',
        destructive: true,
        confirmText: 'تنفيذ الدمج',
      });
      if (!ok) return;
    }

    setMergeBusy(true);
    setMergeError(null);
    try {
      const res = await api.adminMergePlaces({
        source_id: src,
        target_id: tgt,
        keep_description: keepDescription,
        dry_run: dryRun,
      });
      if (dryRun) {
        setPreview(res);
      } else {
        setPreview(null);
        setSourceId('');
        setTargetId('');
        notify.success(`تم دمج «${res.source.name}» في «${res.target.name}» بنجاح.`);
        onMerged();
        if (canReview && auditResult) {
          void runAudit();
        }
      }
    } catch (e) {
      setMergeError(apiErrorMessage(e, 'تعذّر تنفيذ عملية الدمج'));
    } finally {
      setMergeBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>تدقيق جودة البيانات ودمج المكررات</DialogTitle>
          <DialogDescription>
            افحص الأماكن المنشورة لاكتشاف الأسماء المكررة والمتقاربة، ثم ادمج المكررات مع معاينة التغييرات قبل التنفيذ.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {canReview && (
            <section aria-label="نتائج تدقيق الأماكن" className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">تدقيق الأماكن المنشورة</h3>
                  {auditResult && (
                    <p className="text-xs text-muted-foreground">
                      تم فحص <span dir="ltr">{auditResult.approved_places_checked}</span> مكاناً منشوراً.
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void runAudit()}
                  disabled={auditLoading}
                  className="gap-1.5"
                >
                  {auditLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : auditResult ? (
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <SearchCheck className="h-4 w-4" aria-hidden="true" />
                  )}
                  {auditResult ? 'إعادة الفحص' : 'تشغيل التدقيق'}
                </Button>
              </div>

              {auditError && (
                <Alert variant="destructive">
                  <AlertDescription>{auditError}</AlertDescription>
                </Alert>
              )}

              {auditResult && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(auditResult.counts).map(([kind, count]) => (
                      <Badge key={kind} variant={count > 0 ? 'secondary' : 'outline'} className="gap-1.5">
                        <span>{AUDIT_KIND_LABELS[kind] ?? kind}</span>
                        <span dir="ltr" className="tabular-nums font-bold">
                          {count}
                        </span>
                      </Badge>
                    ))}
                  </div>

                  {(auditResult.findings.duplicate_names?.length ?? 0) > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-muted-foreground">أسماء مكررة</h4>
                      <ul className="max-h-56 space-y-2 overflow-y-auto pe-1">
                        {auditResult.findings.duplicate_names!.map((group) => (
                          <li
                            key={`${group.folded_name}-${group.members[0]?.id ?? 0}`}
                            className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-foreground">{group.folded_name}</span>
                              <Badge variant={group.likely === 'duplicate' ? 'destructive' : 'outline'}>
                                {VERDICT_LABELS[group.likely] ?? group.likely}
                              </Badge>
                            </div>
                            <div className="space-y-1">
                              {group.members.map((m, idx) => (
                                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <a
                                      href={m.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-medium text-primary hover:underline"
                                    >
                                      <span dir="ltr">#{m.id}</span> {m.name}
                                    </a>
                                    <span className="ms-2 text-muted-foreground">
                                      ({m.photos_count} صور · {m.saves_count} حفظ · {m.km_from_first} كم)
                                    </span>
                                  </div>
                                  {canMerge && idx > 0 && group.members[0] && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 px-2 text-xs"
                                      onClick={() => prefillMerge(m.id, group.members[0].id)}
                                    >
                                      دمج في #{group.members[0].id}
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(auditResult.findings.nearby_similar?.length ?? 0) > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-muted-foreground">أماكن متقاربة ومتشابهة</h4>
                      <ul className="max-h-44 space-y-1.5 overflow-y-auto pe-1">
                        {auditResult.findings.nearby_similar!.map((pair, i) => {
                          const [first, second] = pair.places;
                          if (!first || !second) return null;
                          return (
                            <li
                              key={`${first.id}-${second.id}-${i}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 p-2 text-xs"
                            >
                              <span>
                                <span dir="ltr">#{first.id}</span> {first.name} ↔{' '}
                                <span dir="ltr">#{second.id}</span> {second.name}{' '}
                                <span className="text-muted-foreground">({pair.distance_km} كم)</span>
                              </span>
                              {canMerge && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => prefillMerge(second.id, first.id)}
                                >
                                  دمج #{second.id} في #{first.id}
                                </Button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {canMerge && (
            <section aria-label="دمج مكانين" className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex items-center gap-2">
                <GitMerge className="h-4 w-4 text-primary" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">دمج مكان مكرر في مكان أساسي</h3>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="merge-source-id">معرّف المصدر (سيُدمج ويُخفى)</Label>
                  <Input
                    id="merge-source-id"
                    dir="ltr"
                    inputMode="numeric"
                    value={sourceId}
                    onChange={(e) => {
                      setSourceId(e.target.value);
                      setPreview(null);
                    }}
                    placeholder="مثال: 142"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="merge-target-id">معرّف الهدف (سيبقى منشوراً)</Label>
                  <Input
                    id="merge-target-id"
                    dir="ltr"
                    inputMode="numeric"
                    value={targetId}
                    onChange={(e) => {
                      setTargetId(e.target.value);
                      setPreview(null);
                    }}
                    placeholder="مثال: 85"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="merge-keep-description">الوصف المُعتمد</Label>
                  <Select
                    value={keepDescription}
                    onValueChange={(v) => {
                      setKeepDescription(v as PlaceMergeKeepDescription);
                      setPreview(null);
                    }}
                  >
                    <SelectTrigger id="merge-keep-description">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="target">وصف الهدف</SelectItem>
                      <SelectItem value="source">وصف المصدر</SelectItem>
                      <SelectItem value="longer">الأطول تلقائياً</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {mergeError && (
                <Alert variant="destructive">
                  <AlertDescription>{mergeError}</AlertDescription>
                </Alert>
              )}

              {preview && (
                <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs">
                  <p className="font-semibold text-foreground">
                    معاينة الدمج: «{preview.source.name}» (#{preview.source.id}) ← «{preview.target.name}» (#
                    {preview.target.id})
                  </p>
                  <ul className="list-disc space-y-1 ps-4 text-muted-foreground">
                    <li>
                      الصور المنقولة: <strong className="text-foreground">{preview.photos.moved_count}</strong> (المتبقي
                      على المصدر: {preview.photos.left_on_source_count})
                    </li>
                    <li>
                      عناصر الحفظ المنقولة: <strong className="text-foreground">{preview.saves.moved_count}</strong> (
                      {preview.saves.deduplicated_count} مكررة)
                    </li>
                    <li>
                      البلاغات المفتوحة المنقولة:{' '}
                      <strong className="text-foreground">{preview.reports.moved_count}</strong>
                    </li>
                    <li>
                      التحويل الدائم (301): <span dir="ltr">{preview.redirect.from}</span> →{' '}
                      <span dir="ltr">{preview.redirect.to}</span>
                    </li>
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={mergeBusy}
                  onClick={() => void runMerge(true)}
                >
                  {mergeBusy && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  معاينة الدمج
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={mergeBusy || !preview}
                  onClick={() => void runMerge(false)}
                >
                  تنفيذ الدمج
                </Button>
              </div>
            </section>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إغلاق
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
