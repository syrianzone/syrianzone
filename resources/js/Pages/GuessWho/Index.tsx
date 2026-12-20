import React, { useState, useEffect } from 'react';
import { router } from '@inertiajs/react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Play, Plus, Users, ShieldAlert, HelpCircle, Layers, Tv, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/Components/ui/card';
import { Badge } from '@/Components/ui/badge';
import { guessWhoApi } from '@/Domain/guesswho/api';
import { getGuessWhoSessionId } from '@/Lib/guessWhoSession';
import { useTabList } from '@/Lib/useTabList';
import { notify } from '@/Lib/notify';

interface Category {
  id: number;
  name_ar: string;
  name_en: string;
  slug: string;
  characters_count: number;
}

interface IndexProps {
  categories: Category[];
  total_characters: number;
}

export default function GuessWhoIndex({ categories, total_characters }: IndexProps) {
  const [selectedCat, setSelectedCat] = useState<number | 'random' | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const tabs = useTabList({ ids: ['create', 'join'] as const, active: activeTab, onChange: setActiveTab });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (error === 'room_full') {
      setErrorMessage('عذراً، هذه الغرفة ممتلئة بالكامل ولا يمكنك الانضمام إليها.');
      const url = new URL(window.location.href);
      url.searchParams.delete('error');
      window.history.replaceState({}, document.title, url.pathname);
    }
  }, []);

  const handleCreateRoom = async () => {
    if (!selectedCat) return;
    setLoading(true);
    try {
      const res = await guessWhoApi.createRoom(selectedCat, getGuessWhoSessionId());
      router.visit(`/guesswho/room/${res.room_code}`);
    } catch (err) {
      notify.error('تعذر إنشاء الغرفة.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const code = roomCodeInput.trim();
    if (!code) return;
    // A path segment, not a path: "a/b" or "../x" must not route elsewhere.
    router.visit(`/guesswho/room/${encodeURIComponent(code)}`);
  };

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          breadcrumbs={[
            { label: 'الألعاب', href: '/games' },
            { label: 'لعبة مَنْ هُوَ؟' },
          ]}
          title="لعبة مَنْ هُوَ؟"
          description="تحدّ صديقك في لعبة التخمين الشهيرة بالاتصال المباشر! اطرح الأسئلة الذكية واستبعد الشخصيات لتكشف بطاقة خصمك السرية أولاً."
          divider
        />

        <PageBody className="space-y-6 pt-6">

          {errorMessage && (
            <div role="alert" className="p-4 bg-destructive/10 border border-destructive/30 text-destructive rounded-2xl flex items-center justify-between gap-3 text-sm font-bold">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button 
                onClick={() => setErrorMessage(null)} 
                className="text-destructive/60 hover:text-destructive transition shrink-0"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
            <Card className="bg-card border-border text-card-foreground rounded-2xl shadow-sm overflow-hidden">
              <div {...tabs.tabListProps} className="flex border-b border-border bg-muted/40 p-2 gap-2">
                <button
                  type="button"
                  {...tabs.tabProps('create')}
                  className={`flex-1 py-2.5 px-4 rounded-xl font-black text-sm md:text-base transition-all flex items-center justify-center gap-2 ${
                    activeTab === 'create'
                      ? 'bg-card text-primary shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card/40'
                  }`}
                >
                  <Plus className="h-4 w-4" /> إنشاء تحدٍّ جديد
                </button>
                <button
                  type="button"
                  {...tabs.tabProps('join')}
                  className={`flex-1 py-2.5 px-4 rounded-xl font-black text-sm md:text-base transition-all flex items-center justify-center gap-2 ${
                    activeTab === 'join'
                      ? 'bg-card text-primary shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card/40'
                  }`}
                >
                  <Play className="h-4 w-4" /> انضمام لغرفة قائمة
                </button>
              </div>

              <CardContent className="p-5 md:p-6">
                {activeTab === 'create' ? (
                  <div {...tabs.panelProps('create')} className="space-y-5">
                    <div>
                      <h2 className="text-lg font-extrabold text-foreground mb-1">اختر فئة الشخصيات</h2>
                      <p className="text-xs text-muted-foreground mb-4">سيتم سحب 24 شخصية من الفئة المحددة بشكل متطابق لك ولخصمك.</p>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto ps-1">
                        {total_characters >= 12 && (
                          <button
                            type="button"
                            aria-pressed={selectedCat === 'random'}
                            onClick={() => setSelectedCat('random')}
                            className={`p-4 rounded-xl border text-start transition-all flex flex-col justify-between gap-3 ${
                              selectedCat === 'random'
                                ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                                : 'border-transparent bg-muted/40 hover:bg-muted/70'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Layers className={`h-5 w-5 ${selectedCat === 'random' ? 'text-primary' : 'text-muted-foreground'}`} />
                              <span className="font-extrabold text-base">عشوائي من كل الفئات</span>
                            </div>
                            <div className="flex justify-between items-center w-full">
                              <span className="text-xs text-muted-foreground">خليط عشوائي ممتع</span>
                              <Badge variant="secondary" className={selectedCat === 'random' ? 'text-primary bg-primary/10' : ''}>
                                {total_characters} شخصية متاحة
                              </Badge>
                            </div>
                          </button>
                        )}

                        {categories.length === 0 ? (
                          <div className="col-span-full text-center py-12 text-muted-foreground text-sm">
                            لا توجد فئات متاحة حالياً.
                          </div>
                        ) : (
                          categories.map(cat => (
                            <button
                              key={cat.id}
                              type="button"
                              aria-pressed={selectedCat === cat.id}
                              onClick={() => setSelectedCat(cat.id)}
                              className={`p-4 rounded-xl border text-start transition-all flex flex-col justify-between gap-3 ${
                                selectedCat === cat.id
                                  ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                                  : 'border-transparent bg-muted/40 hover:bg-muted/70'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <Tv className={`h-5 w-5 ${selectedCat === cat.id ? 'text-primary' : 'text-muted-foreground'}`} />
                                <span className="font-extrabold text-base">{cat.name_ar}</span>
                              </div>
                              <div className="flex justify-between items-center w-full">
                                <span className="text-xs text-muted-foreground">لعب ببطاقات الفئة المخصصة</span>
                                <Badge variant="secondary" className={selectedCat === cat.id ? 'text-primary bg-primary/10' : ''}>
                                  {cat.characters_count} شخصية
                                </Badge>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    <Button
                      onClick={handleCreateRoom}
                      disabled={!selectedCat || loading}
                      className="w-full py-6 bg-primary text-primary-foreground hover:bg-primary/90 font-black rounded-xl text-base shadow-sm transition-all flex items-center justify-center gap-2"
                    >
                      {loading ? 'جاري إنشاء الغرفة وتحميل الشخصيات...' : 'أنشئ غرفة اللعب الآن'}
                    </Button>
                  </div>
                ) : (
                  <div {...tabs.panelProps('join')} className="space-y-6 max-w-md mx-auto py-4">
                    <form onSubmit={handleJoinRoom} className="space-y-5">
                      <div className="text-center">
                        <h2 className="text-lg font-extrabold text-foreground mb-1">انضم إلى صديقك</h2>
                        <p className="text-xs text-muted-foreground">أدخل رمز الغرفة المكون من الأحرف الذي شاركه معك صديقك.</p>
                      </div>

                      <div className="space-y-2">
                        <label htmlFor="guesswho-room-code" className="text-xs font-bold text-muted-foreground block">رمز الغرفة (Room Code):</label>
                        <input
                          id="guesswho-room-code"
                          type="text"
                          value={roomCodeInput}
                          onChange={e => setRoomCodeInput(e.target.value)}
                          placeholder="أدخل الرمز هنا (مثال: AB12)"
                          className="w-full bg-muted/40 border border-input rounded-xl p-4 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all text-center font-mono text-xl uppercase tracking-widest placeholder:text-muted-foreground/50 placeholder:font-sans placeholder:tracking-normal"
                          required
                          autoComplete="off"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                        />
                      </div>

                      <Button
                        type="submit"
                        className="w-full py-6 font-black rounded-xl text-base bg-primary text-primary-foreground hover:bg-primary/90 transition-all"
                      >
                        انضم للعب فوراً
                      </Button>
                    </form>
                  </div>
                )}
              </CardContent>
            </Card>

            <aside className="space-y-4">
              <Card className="border-border bg-card rounded-2xl">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base font-extrabold text-foreground">
                    <HelpCircle className="text-primary h-5 w-5 shrink-0" aria-hidden="true" />
                    <h2>كيف تلعب لعبة "من هو؟"؟</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ol className="space-y-4">
                    <li className="flex items-start gap-3">
                      <span className="h-7 w-7 bg-primary/10 rounded-full flex items-center justify-center font-black text-primary text-xs shrink-0 mt-0.5">1</span>
                      <div className="space-y-0.5">
                        <span className="font-extrabold text-sm text-foreground block">اختر بطلاً سرياً</span>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          يختار كل لاعب بطاقة بطل سرّي في بداية اللعبة. هدف خصمك هو معرفة من هو بطلّك السري، والعكس صحيح!
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="h-7 w-7 bg-primary/10 rounded-full flex items-center justify-center font-black text-primary text-xs shrink-0 mt-0.5">2</span>
                      <div className="space-y-0.5">
                        <span className="font-extrabold text-sm text-foreground block">اطرح أسئلة ذكية</span>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          تبادل الأسئلة التي يُجاب عليها بـ "نعم" أو "لا" (مثلاً: "هل بطلّك لديه لحية؟"). استبعد الشخصيات بالنقر عليها وتظليلها بناءً على الإجابة.
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="h-7 w-7 bg-primary/10 rounded-full flex items-center justify-center font-black text-primary text-xs shrink-0 mt-0.5">3</span>
                      <div className="space-y-0.5">
                        <span className="font-extrabold text-sm text-foreground block">خَمِّن البطل لتفوز</span>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          عندما يتبقى لديك بطل واحد محتمل وتتأكد من إجابتك، استخدم زر "تخمين الشخصية". التخمين الصحيح يفوزك باللعبة مباشرة!
                        </p>
                      </div>
                    </li>
                  </ol>
                </CardContent>
              </Card>

              <div className="p-4 bg-muted/40 rounded-2xl flex gap-3 text-xs text-muted-foreground leading-relaxed">
                <ShieldAlert className="h-5 w-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <strong>تنويه للاتصال:</strong> نستخدم تقنية WebRTC الحديثة لتوصيل البيانات مباشرة بين أجهزتكم (P2P). يفضل استخدام وسيلة اتصال صوتية أو مرئية خارجية مع صديقك أثناء اللعب للتحدث وطرح الأسئلة بشكل تفاعلي.
                </p>
              </div>
            </aside>
          </div>
        </PageBody>
      </div>
    </MainLayout>
  );
}
