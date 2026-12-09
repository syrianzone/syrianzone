import { useCallback, useEffect, useState } from 'react';
import {
  FileJson,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/Components/ui/card';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/Components/ui/table';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { formatIngredientLine, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  RecipeAiModelsPayload,
  RecipeAiProcessResult,
  RecipeBulkImportResult,
  RecipeModuleSettings,
} from '@/Domain/recipes/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';
import { cn } from '@/Lib/utils';

export interface AiAndImportTabProps {
  settings: RecipeModuleSettings;
  onSettingsChange: (settings: RecipeModuleSettings) => void;
  onDataChanged: () => void;
}

function BudgetMeter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const safeLimit = Math.max(1, limit);
  const ratio = Math.min(100, Math.round((used / safeLimit) * 100));
  const barTone =
    ratio >= 90 ? 'bg-destructive' : ratio >= 70 ? 'bg-warning' : 'bg-primary';

  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-muted-foreground tabular-nums" dir="ltr">
          {toWesternDigits(used)} / {toWesternDigits(limit)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={used}
        aria-valuemin={0}
        aria-valuemax={limit}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full transition-all', barTone)}
          style={{ width: `${ratio}%` }}
        />
      </div>
    </div>
  );
}

function parseImportJson(raw: string): {
  recipes: Array<Record<string, unknown>> | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { recipes: null, error: null };

  try {
    const parsed: unknown = JSON.parse(trimmed);
    let rows: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      rows = parsed;
    } else if (
      parsed !== null &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { recipes?: unknown }).recipes)
    ) {
      rows = (parsed as { recipes: unknown[] }).recipes;
    }

    if (!rows) {
      return {
        recipes: null,
        error: 'يجب أن يكون الملف مصفوفة JSON أو كائناً يحتوي على الحقل "recipes".',
      };
    }

    if (rows.length === 0) {
      return { recipes: null, error: 'قائمة الوصفات فارغة.' };
    }

    if (rows.length > 100) {
      return {
        recipes: null,
        error: `الحد الأقصى للاستيراد في الدفعة الواحدة هو 100 وصفة (الحالي: ${toWesternDigits(rows.length)}).`,
      };
    }

    const objects = rows.filter(
      (item): item is Record<string, unknown> => item !== null && typeof item === 'object' && !Array.isArray(item),
    );
    if (objects.length !== rows.length) {
      return { recipes: null, error: 'كل عنصر داخل قائمة الوصفات يجب أن يكون كائن JSON صالحاً.' };
    }

    return { recipes: objects, error: null };
  } catch {
    return { recipes: null, error: 'صيغة JSON غير صالحة. تحقق من الأقواس وعلامات التنصيص.' };
  }
}

export function AiAndImportTab({
  settings,
  onSettingsChange,
  onDataChanged,
}: AiAndImportTabProps) {
  const can = useCan();
  const canAi = can('recipes.ai');
  const canImport = can('recipes.import');
  const canEdit = can('recipes.edit');

  // Gemini AI state
  const [aiInfo, setAiInfo] = useState<RecipeAiModelsPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>(settings.gemini_model);
  const [savingModel, setSavingModel] = useState(false);

  // Parser Test Bench state
  const [rawIngredients, setRawIngredients] = useState('');
  const [rawSteps, setRawSteps] = useState('');
  const [locale, setLocale] = useState<'ar' | 'en'>('ar');
  const [processing, setProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [processResult, setProcessResult] = useState<RecipeAiProcessResult | null>(null);

  // Bulk JSON Import state
  const [jsonText, setJsonText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<RecipeBulkImportResult | null>(null);

  const loadAiModels = useCallback(async () => {
    if (!canAi) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const payload = await recipesApi.adminAiModels();
      setAiInfo(payload);
      setSelectedModel(payload.active_model || settings.gemini_model);
    } catch (e) {
      setAiError(apiErrorMessage(e, 'تعذّر تحميل بيانات نماذج Gemini.'));
    } finally {
      setAiLoading(false);
    }
  }, [canAi, settings.gemini_model]);

  useEffect(() => {
    loadAiModels();
  }, [loadAiModels]);

  const handleSaveModel = async () => {
    if (!selectedModel.trim()) return;
    setSavingModel(true);
    try {
      const updated = await recipesApi.adminUpdateSettings({ gemini_model: selectedModel });
      onSettingsChange(updated);
      notify.success('تم حفظ نموذج Gemini الافتراضي.');
      await loadAiModels();
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر حفظ نموذج الذكاء الاصطناعي.'));
    } finally {
      setSavingModel(false);
    }
  };

  const handleProcessTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawIngredients.trim() && !rawSteps.trim()) {
      setProcessError('يرجى إدخال المكونات أو خطوات التحضير للمعالجة.');
      return;
    }

    setProcessing(true);
    setProcessError(null);
    try {
      const res = await recipesApi.adminAiProcess({
        ingredients: rawIngredients.trim() || null,
        steps: rawSteps.trim() || null,
        locale,
      });
      setProcessResult(res);
      notify.success('تم تحليل وتنسيق الوصفة بالذكاء الاصطناعي.');
      await loadAiModels();
    } catch (err) {
      const msg = apiErrorMessage(err, 'تعذّر معالجة النص بالذكاء الاصطناعي.');
      setProcessError(msg);
      notify.error(msg);
    } finally {
      setProcessing(false);
    }
  };

  const parsedImport = parseImportJson(jsonText);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setJsonText(text);
      setImportResult(null);
    } catch {
      notify.error('تعذّر قراءة الملف المحدد.');
    } finally {
      e.target.value = '';
    }
  };

  const handleBulkImport = async () => {
    if (!parsedImport.recipes) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await recipesApi.adminBulkImport(parsedImport.recipes);
      setImportResult(res);
      if (res.failed === 0) {
        notify.success(`تم استيراد ${toWesternDigits(res.success)} وصفة بنجاح.`);
      } else {
        notify.warning(
          `تم استيراد ${toWesternDigits(res.success)} وصفة، وفشل ${toWesternDigits(res.failed)} وصفة.`,
        );
      }
      onDataChanged();
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إتمام عملية الاستيراد الجماعي.'));
    } finally {
      setImporting(false);
    }
  };

  const modelOptions = (() => {
    const base = aiInfo?.models ?? [];
    if (selectedModel && !base.some((m) => m.value === selectedModel)) {
      return [{ value: selectedModel, label: selectedModel }, ...base];
    }
    return base;
  })();

  return (
    <div className="space-y-6">
      {/* Gemini AI Section */}
      {canAi && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                  مساعد Gemini للوصفات
                </CardTitle>
                <CardDescription>
                  حالة الربط، النموذج النشط، واستهلاك الحصص الزمنية لخدمة الذكاء الاصطناعي.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {aiInfo && (
                  <Badge variant={aiInfo.configured ? 'success' : 'destructive'}>
                    {aiInfo.configured ? 'مهيّأ' : 'غير مهيّأ'}
                  </Badge>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiLoading}
                  onClick={loadAiModels}
                >
                  <RefreshCw className={cn('me-1 h-3.5 w-3.5', aiLoading && 'animate-spin')} aria-hidden="true" />
                  تحديث
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {aiError && (
                <Alert variant="destructive">
                  <AlertDescription>{aiError}</AlertDescription>
                </Alert>
              )}

              {aiLoading && !aiInfo ? (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  جارٍ تحميل حالة الذكاء الاصطناعي...
                </div>
              ) : aiInfo ? (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <BudgetMeter
                      label="حصة الطلبات في الدقيقة"
                      used={aiInfo.budget.minute_used}
                      limit={aiInfo.budget.minute_limit}
                    />
                    <BudgetMeter
                      label="حصة الطلبات اليومية"
                      used={aiInfo.budget.day_used}
                      limit={aiInfo.budget.day_limit}
                    />
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[240px] flex-1 space-y-1.5">
                      <Label htmlFor="ai-active-model">النموذج النشط</Label>
                      <Select value={selectedModel} onValueChange={setSelectedModel}>
                        <SelectTrigger id="ai-active-model" dir="ltr">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {modelOptions.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} dir="ltr">
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {canEdit && (
                      <Button
                        type="button"
                        disabled={savingModel || !selectedModel}
                        onClick={handleSaveModel}
                      >
                        {savingModel ? (
                          <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
                        )}
                        حفظ النموذج
                      </Button>
                    )}
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>

          {/* AI Recipe Parser Test Bench */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">منصة اختبار تحليل الوصفات بالذكاء الاصطناعي</CardTitle>
              <CardDescription>
                ألصق نص المكونات و/أو خطوات التحضير لاختبار تحويلها إلى مجموعات مهيكلة واقتراح الوسوم.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleProcessTest} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ai-raw-ingredients">نص المكونات الخام</Label>
                    <Textarea
                      id="ai-raw-ingredients"
                      rows={5}
                      value={rawIngredients}
                      onChange={(e) => setRawIngredients(e.target.value)}
                      placeholder="مثال: 2 كوب رز بسمتي منقوع، 500 غ لحم مفروم، ملعقة صغيرة بهارات..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ai-raw-steps">نص خطوات التحضير الخام</Label>
                    <Textarea
                      id="ai-raw-steps"
                      rows={5}
                      value={rawSteps}
                      onChange={(e) => setRawSteps(e.target.value)}
                      placeholder="مثال: نسخن الزيت في قدر، نقلي البصل ثم نضيف اللحم..."
                    />
                  </div>
                </div>

                {processError && (
                  <Alert variant="destructive">
                    <AlertDescription>{processError}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="ai-parse-locale" className="shrink-0">
                      لغة المخرجات
                    </Label>
                    <Select value={locale} onValueChange={(v) => setLocale(v as 'ar' | 'en')}>
                      <SelectTrigger id="ai-parse-locale" className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ar">العربية</SelectItem>
                        <SelectItem value="en">English</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button type="submit" disabled={processing}>
                    {processing ? (
                      <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="me-1.5 h-4 w-4" aria-hidden="true" />
                    )}
                    {processing ? 'جارٍ التحليل...' : 'تشغيل التحليل'}
                  </Button>
                </div>
              </form>

              {processResult && (
                <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-4">
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">المكونات المهيكلة</h3>
                    {processResult.ingredient_groups.length === 0 ? (
                      <p className="text-xs text-muted-foreground">لم يُستخرج أي مكونات.</p>
                    ) : (
                      <div className="space-y-2">
                        {processResult.ingredient_groups.map((group, idx) => (
                          <div key={idx} className="rounded-md border border-border bg-card p-3">
                            {group.name && (
                              <p className="mb-1 text-xs font-semibold text-primary">{group.name}</p>
                            )}
                            <ul className="list-disc space-y-0.5 ps-5 text-sm">
                              {group.items.map((item, i) => (
                                <li key={i}>
                                  {formatIngredientLine({
                                    name: item.name,
                                    amount: item.amount ?? null,
                                    unit: item.unit ?? null,
                                    descriptor: item.descriptor ?? null,
                                  })}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">خطوات التحضير المهيكلة</h3>
                    {processResult.step_groups.length === 0 ? (
                      <p className="text-xs text-muted-foreground">لم تُستخرج أي خطوات.</p>
                    ) : (
                      <div className="space-y-2">
                        {processResult.step_groups.map((group, idx) => (
                          <div key={idx} className="rounded-md border border-border bg-card p-3">
                            {group.name && (
                              <p className="mb-1 text-xs font-semibold text-primary">{group.name}</p>
                            )}
                            <ol className="list-decimal space-y-1 ps-5 text-sm">
                              {group.items.map((step, i) => (
                                <li key={i}>{toWesternDigits(step)}</li>
                              ))}
                            </ol>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-foreground">الوسوم المقترحة</h3>
                    {processResult.suggested_tags.length === 0 ? (
                      <p className="text-xs text-muted-foreground">لا توجد وسوم مقترحة مطابقة.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {processResult.suggested_tags.map((tag) => (
                          <Badge key={tag.id} variant="outline">
                            #{tag.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Bulk JSON Importer Section */}
      {canImport && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileJson className="h-4 w-4 text-primary" aria-hidden="true" />
              الاستيراد الجماعي للوصفات (JSON)
            </CardTitle>
            <CardDescription>
              ارفع ملف JSON أو ألصق مصفوفة وصفات (حتى 100 وصفة في الدفعة الواحدة). يدعم{' '}
              <code dir="ltr">[...]</code> أو <code dir="ltr">{'{"recipes": [...]}'}</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Label htmlFor="bulk-json-file" className="sr-only">
                  اختيار ملف JSON
                </Label>
                <label
                  htmlFor="bulk-json-file"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>رفع ملف JSON</span>
                </label>
                <input
                  id="bulk-json-file"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </div>

              {parsedImport.recipes && (
                <Badge variant="secondary" className="tabular-nums">
                  عدد الوصفات الجاهزة للاستيراد: {toWesternDigits(parsedImport.recipes.length)}
                </Badge>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bulk-json-textarea">محتوى JSON</Label>
              <Textarea
                id="bulk-json-textarea"
                dir="ltr"
                rows={8}
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setImportResult(null);
                }}
                placeholder='[{"name": "كبة مقلية", "city": "حلب", "difficulty": "متوسطة", "steps": ["..."]}]'
                className="font-mono text-xs"
                {...fieldA11y('bulk-json-error', parsedImport.error ?? undefined)}
              />
              <FieldError id="bulk-json-error" message={parsedImport.error ?? undefined} />
            </div>

            <div className="flex justify-end gap-2">
              {jsonText.trim() !== '' && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={importing}
                  onClick={() => {
                    setJsonText('');
                    setImportResult(null);
                  }}
                >
                  مسح
                </Button>
              )}
              <Button
                type="button"
                disabled={importing || !parsedImport.recipes}
                onClick={handleBulkImport}
              >
                {importing ? (
                  <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="me-1.5 h-4 w-4" aria-hidden="true" />
                )}
                {importing ? 'جارٍ الاستيراد...' : 'بدء الاستيراد'}
              </Button>
            </div>

            {importResult && (
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="outline" className="tabular-nums">
                    الإجمالي: {toWesternDigits(importResult.total)}
                  </Badge>
                  <Badge variant="success" className="tabular-nums">
                    نجح: {toWesternDigits(importResult.success)}
                  </Badge>
                  <Badge variant={importResult.failed > 0 ? 'destructive' : 'secondary'} className="tabular-nums">
                    فشل: {toWesternDigits(importResult.failed)}
                  </Badge>
                </div>

                {importResult.errors.length > 0 && (
                  <Table regionLabel="أخطاء الاستيراد الجماعي">
                    <TableHeader>
                      <TableRow>
                        <TableHead>الفهرس</TableHead>
                        <TableHead>اسم الوصفة</TableHead>
                        <TableHead>الخطأ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {importResult.errors.map((errItem, idx) => (
                        <TableRow key={`${errItem.index}-${idx}`}>
                          <TableCell className="tabular-nums">{toWesternDigits(errItem.index + 1)}</TableCell>
                          <TableCell>{errItem.name || '—'}</TableCell>
                          <TableCell className="text-destructive">{errItem.error}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
