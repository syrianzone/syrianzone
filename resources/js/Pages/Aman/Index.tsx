import React, { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  ChevronLeft,
  ExternalLink,
  Share2,
  Type,
} from 'lucide-react';
import {
  AmanChecklistIcon,
  AmanLinksIcon,
  AmanQrIcon,
  AmanReelsIcon,
  AmanSimulatorIcon,
  CurrencyIcon,
  FakeNewsTestIcon,
  GovAppsIcon,
  PhonebookIcon,
  SyOfficialIcon,
} from '@/Components/Icons/ProjectIcons';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { CardGrid, PageBody, PageHeader } from '@/Components/layout';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import {
  AMAN_CHECKLIST_ITEM_IDS,
  AMAN_REEL_IDS,
  AMAN_SHARE_URLS,
  AMAN_TRACKS,
  buildWhatsAppShareUrl,
} from '@/Domain/aman/tracks';
import { readChecklistState, readReelsProgress } from '@/Domain/aman/storage';
import MainLayout from '@/Layouts/MainLayout';
import { cn } from '@/Lib/utils';
import AmanShareCard from './_components/AmanShareCard';
import HubLiveTestCard from './_components/HubLiveTestCard';
import { useComfortMode } from './_lib/useComfortMode';

interface VerifiedDirectoryLink {
  href: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const VERIFIED_DIRECTORIES: readonly VerifiedDirectoryLink[] = [
  {
    href: '/govapps',
    title: 'التطبيقات الحكومية والمالية الرسمية',
    description: 'روابط شام كاش والتطبيقات المعتمدة مباشرةً دون مواقع منتحِلة.',
    icon: GovAppsIcon,
  },
  {
    href: '/syofficial',
    title: 'الحسابات الرسمية الموثّقة',
    description: 'قارن معرّفات الوزارات والهيئات قبل تصديق أي منشور أو إعلان.',
    icon: SyOfficialIcon,
  },
  {
    href: '/phonebook',
    title: 'دليل الهاتف والطوارئ',
    description: 'أرقام المؤسسات والخدمات الموثّقة قبل الرد أو تحويل أي مبلغ.',
    icon: PhonebookIcon,
  },
  {
    href: '/currency',
    title: 'محوّل الليرة الجديدة والقديمة',
    description: 'تحقّق من الحسبة والفئات الرسمية للعملة أثناء التحويلات اليومية.',
    icon: CurrencyIcon,
  },
];

const FAMILY_SHARE_TEXT = [
  'أمان — دليلك للأمان الرقمي في سوريا',
  'تذكير مهم للعائلة: لا تشارك رمز التحقق (OTP) مع أي شخص، ولا تثبّت تطبيقات مالية من روابط واتساب أو تيليجرام.',
  `تصفّح الريلز والمحاكي وقوائم الفحص: ${AMAN_SHARE_URLS.hub}`,
].join('\n');

export default function AmanIndex() {
  const { comfortMode, toggleComfortMode } = useComfortMode();
  const [answeredReelsCount, setAnsweredReelsCount] = useState(0);
  const [completedChecklistCount, setCompletedChecklistCount] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);

  const totalChecklistItems = AMAN_CHECKLIST_ITEM_IDS.length;

  // Hydrate local progress counters post-mount so SSR and initial render always match.
  useEffect(() => {
    const reelsProgress = readReelsProgress();
    setAnsweredReelsCount(Object.keys(reelsProgress.answered).length);

    const checklistState = readChecklistState();
    const validChecklistIds = new Set(AMAN_CHECKLIST_ITEM_IDS);
    const done = Object.entries(checklistState).filter(
      ([id, checked]) => checked && validChecklistIds.has(id),
    ).length;
    setCompletedChecklistCount(done);
  }, []);

  const checklistPct =
    totalChecklistItems > 0
      ? Math.round((completedChecklistCount / totalChecklistItems) * 100)
      : 0;

  const whatsappHref = useMemo(() => buildWhatsAppShareUrl(FAMILY_SHARE_TEXT), []);

  const tools = [
    {
      href: '/aman/links',
      title: 'فحص الروابط',
      description: 'اعرف أين ورد الرابط في الأدلة السورية، وتحقّق من التحذيرات المعروفة قبل فتحه.',
      icon: AmanLinksIcon,
      meta: null as string | null,
    },
    {
      href: '/aman/qr',
      title: 'فحص رمز QR',
      description: 'امسح الرمز بالكاميرا لتعرف مصدر الرابط والتحذيرات المعروفة.',
      icon: AmanQrIcon,
      meta: null as string | null,
    },
    {
      href: '/aman/simulator',
      title: 'يوم بلا احتيال',
      description:
        'هاتف سوري تفاعلي كامل بالتطبيقات والإشعارات: افتح الرسائل المشبوهة والتقط علامات الخطر مباشرة داخل المتصفح وتيليجرام وواتساب.',
      icon: AmanSimulatorIcon,
      meta: null as string | null,
    },
    {
      href: '/aman/reels',
      title: 'ريلز الأمان',
      description:
        'بطاقات سريعة تفاعلية بملء الشاشة لأشهر 20 حيلة احتيال رقمي في سوريا مع القاعدة الذهبية لكل موقف.',
      icon: AmanReelsIcon,
      meta: answeredReelsCount > 0 ? `${answeredReelsCount}/${AMAN_REEL_IDS.length}` : null,
    },
    {
      href: '/aman/fakenews',
      title: 'هل تميّزها؟',
      description:
        'اسحب البطاقة للتمييز بين الخبر الحقيقي والشائعة والمراسيم المفبركة — موثّق عبر تأكّد.',
      icon: FakeNewsTestIcon,
      meta: null as string | null,
    },
    {
      href: '/aman/checklist',
      title: 'فحص أمانك في 3 دقائق',
      description:
        'قوائم عملية لتنظيف عادات ما بعد العقوبات وتحصين واتساب وشام كاش وهاتف الوالدين.',
      icon: AmanChecklistIcon,
      meta: completedChecklistCount > 0 ? `${checklistPct}%` : null,
    },
  ];

  return (
    <MainLayout>
      <div
        dir="rtl"
        className={cn(
          'min-h-[calc(100svh-var(--sz-navbar-h))] bg-background text-foreground',
          comfortMode && 'text-[17px] leading-8',
        )}
      >
        <PageHeader
          title="أمان — دليلك للأمان الرقمي في سوريا"
          description="تدرّب عملياً على كشف حيل شام كاش وواتساب والبطاقات البنكية وتطبيقات APK المعدّلة، واختبر تمييز الشائعات مع قوائم فحص سريعة."
          divider
          actions={
            <>
              <Button
                type="button"
                variant={comfortMode ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={comfortMode}
                onClick={toggleComfortMode}
                title="تكبير الخط وتوسيع المسافات لراحة القراءة"
                className={cn(
                  'h-9 gap-1.5 bg-card',
                  comfortMode && 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15',
                )}
              >
                <Type className="h-4 w-4" aria-hidden="true" />
                <span>{comfortMode ? 'الوضع المريح' : 'خط كبير'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="h-9 gap-1.5 bg-card"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>مشاركة مع العائلة</span>
              </Button>
            </>
          }
        />

        <PageBody className="pt-6 space-y-8">
          {/* Main Tools Grid */}
          <section aria-labelledby="aman-experiences-heading" className="space-y-3.5">
            <SectionHeading id="aman-experiences-heading">أدوات أمان</SectionHeading>

            <CardGrid columns={2}>
              {tools.map((tool) => {
                const Icon = tool.icon;
                const cardClass =
                  'group rounded-[calc(var(--radius)+4px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
                const cardBody = (
                  <article className="flex h-full items-start gap-3.5 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 transition-colors group-hover:border-primary/50">
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40"
                    >
                      <Icon className="h-6 w-6" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3
                          className={cn(
                            'font-display font-extrabold text-foreground transition-colors group-hover:text-primary',
                            comfortMode ? 'text-xl' : 'text-lg',
                          )}
                        >
                          {tool.title}
                        </h3>
                        <div className="flex shrink-0 items-center gap-2">
                          {tool.meta && (
                            <span
                              dir="ltr"
                              className="font-mono text-xs font-bold text-primary tabular-nums"
                            >
                              {tool.meta}
                            </span>
                          )}
                          <ChevronLeft
                            className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                      <p
                        className={cn(
                          'text-muted-foreground',
                          comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm',
                        )}
                      >
                        {tool.description}
                      </p>
                    </div>
                  </article>
                );

                return tool.href === '/aman/qr' ? (
                  <a key={tool.href} href={tool.href} className={cardClass}>
                    {cardBody}
                  </a>
                ) : (
                  <Link key={tool.href} href={tool.href} className={cardClass}>
                    {cardBody}
                  </Link>
                );
              })}
            </CardGrid>
          </section>

          {/* Interactive 10-Second Scam Check */}
          <section aria-labelledby="aman-quick-test-heading" className="space-y-3.5">
            <SectionHeading
              id="aman-quick-test-heading"
              description="اقرأ الرسالة واحكم بنفسك قبل أن تفتح أي رابط أو تشارك أي رمز."
            >
              اختبر نفسك في 10 ثوانٍ
            </SectionHeading>

            <HubLiveTestCard comfortMode={comfortMode} />
          </section>

          {/* Syrian Life Tracks (Direct Filtered Entry to Reels) */}
          <section aria-labelledby="aman-tracks-heading" className="space-y-3.5">
            <SectionHeading id="aman-tracks-heading">تصفّح الريلز حسب الموضوع</SectionHeading>

            <CardGrid columns={3}>
              {AMAN_TRACKS.map((track) => (
                <Link
                  key={track.id}
                  href={`/aman/reels?track=${track.id}`}
                  className="group rounded-[calc(var(--radius)+4px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <article className="flex h-full items-start justify-between gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 transition-colors group-hover:border-primary/50">
                    <div className="min-w-0 space-y-1">
                      <h3
                        className={cn(
                          'font-display font-extrabold text-foreground transition-colors group-hover:text-primary',
                          comfortMode ? 'text-lg' : 'text-base',
                        )}
                      >
                        {track.title}
                      </h3>
                      <p
                        className={cn(
                          'text-muted-foreground',
                          comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm',
                        )}
                      >
                        {track.description}
                      </p>
                    </div>
                    <ChevronLeft
                      className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </article>
                </Link>
              ))}
            </CardGrid>
          </section>

          {/* Verified Syrian Zone Official Directories */}
          <section aria-labelledby="aman-directories-heading" className="space-y-3.5">
            <SectionHeading id="aman-directories-heading">
              قنوات التحقّق الرسمية على المساحة السورية
            </SectionHeading>

            <CardGrid columns={4}>
              {VERIFIED_DIRECTORIES.map((dir) => {
                const Icon = dir.icon;
                return (
                  <Link
                    key={dir.href}
                    href={dir.href}
                    className="group rounded-[calc(var(--radius)+4px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <article className="flex h-full flex-col justify-between gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 transition-colors group-hover:border-primary/50">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40">
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <ChevronLeft
                            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </div>
                        <h3
                          className={cn(
                            'font-display font-extrabold text-foreground transition-colors group-hover:text-primary',
                            comfortMode ? 'text-lg' : 'text-base',
                          )}
                        >
                          {dir.title}
                        </h3>
                        <p
                          className={cn(
                            'text-muted-foreground',
                            comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                          )}
                        >
                          {dir.description}
                        </p>
                      </div>
                    </article>
                  </Link>
                );
              })}
            </CardGrid>
          </section>

          {/* Family Share Row */}
          <div className="flex flex-col justify-between gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <div className="space-y-0.5">
              <p className="font-display text-base font-extrabold text-foreground sm:text-lg">
                شارك دليل «أمان» في مجموعة العائلة
              </p>
              <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                ساعد الوالدين والأقارب على التعرّف على حيل رمز التحقق (OTP) والروابط المزيّفة قبل
                الوقوع فيها.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => setShareOpen(true)}
                className="h-9 gap-1.5"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>بطاقة مشاركة للعائلة</span>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 bg-card">
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>واتساب</span>
                </a>
              </Button>
            </div>
          </div>
        </PageBody>

        <ShareImageDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          title="مشاركة بطاقة «أمان» مع العائلة"
          description="احفظ البطاقة كصورة جاهزة لمجموعة العائلة أو أرسلها مباشرة عبر واتساب."
          filename="syrianzone-aman-guide.png"
          shareTitle="أمان — دليلك للأمان الرقمي في سوريا"
          shareText={FAMILY_SHARE_TEXT}
          allowFormatToggle
          defaultFormat="square"
          analyticsModule="aman-hub"
          renderCard={({ themeId, format, cardRef }) => (
            <AmanShareCard
              ref={cardRef}
              themeKey={themeId}
              format={format}
              moduleLabel="مركز أمان"
              shareUrl="syrian.zone/aman"
              eyebrow="تذكير سريع لحماية العائلة"
              contextTag="دليل مجاني"
              headline="لا تشارك رمز التحقق (OTP) أو شاشتك مع أي شخص"
              body="تحقّق دائماً من الروابط الرسمية لشام كاش والتطبيقات الحكومية، وتواصل مع قريبك بالصوت قبل تحويل أي مبلغ."
              highlightLabel="القاعدة الذهبية"
              highlightValue="تحقّق بالصوت قبل أي تحويل"
              facts={['محاكي الهاتف', '20 ريل توعوي', 'فحص في 3 دقائق']}
              footerLabel="شاركها مع العائلة"
              badgeTone="primary"
            />
          )}
        />
      </div>
    </MainLayout>
  );
}
