import React, { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  CreditCard,
  FileWarning,
  KeyRound,
  MessageSquareWarning,
  ShieldAlert,
  Type,
} from 'lucide-react';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
import { Button } from '@/Components/ui/button';
import { AMAN_FIRST_AID, getAmanFirstAidById } from '@/Domain/aman/firstAid';
import type { AmanFirstAidId } from '@/Domain/aman/types';
import MainLayout from '@/Layouts/MainLayout';
import { cn } from '@/Lib/utils';
import FirstAidDetail from './_components/firstAid/FirstAidDetail';
import { useComfortMode } from './_lib/useComfortMode';

const CASE_ICONS: Record<AmanFirstAidId, React.ComponentType<{ className?: string }>> = {
  otp_shared: KeyRound,
  suspicious_link_apk: FileWarning,
  whatsapp_hijacked: MessageSquareWarning,
  money_sent: Banknote,
  card_exposed: CreditCard,
  extortion: ShieldAlert,
};

export default function FirstAid() {
  const { comfortMode, toggleComfortMode } = useComfortMode();
  const [selectedId, setSelectedId] = useState<AmanFirstAidId>(AMAN_FIRST_AID[0].id);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const caseParam = params.get('case') as AmanFirstAidId | null;
    if (caseParam && getAmanFirstAidById(caseParam)) {
      setSelectedId(caseParam);
    }
  }, []);

  const activeScenario = getAmanFirstAidById(selectedId) ?? AMAN_FIRST_AID[0];

  const handleSelectScenario = (id: AmanFirstAidId) => {
    setSelectedId(id);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('case', id);
      const nextUrl = url.toString();
      if (nextUrl !== window.location.href) {
        window.history.replaceState(null, '', nextUrl);
      }
    }
    requestAnimationFrame(() => {
      detailHeadingRef.current?.focus({ preventScroll: false });
    });
  };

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
          title="طوارئ الحساب والإنقاذ الفوري"
          description="اختر ما حدث معك لتنفّذ خطوات الإنقاذ بالترتيب وتغلق الباب أمام المحتال."
          breadcrumbs={[{ label: 'أمان', href: '/aman' }, { label: 'طوارئ الحساب' }]}
          divider
          actions={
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
          }
        />

        {/* 2-Column Triage Console (Desktop) / Compact Picker + Protocol (Mobile) */}
        <PageBody className="pt-5 pb-14">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-7">
            <section
              aria-labelledby="first-aid-triage-heading"
              className="space-y-2.5 lg:sticky lg:top-[calc(var(--sz-navbar-h,4rem)+1rem)]"
            >
              <h2 id="first-aid-triage-heading" className="text-sm font-extrabold text-foreground">
                ماذا حدث معك الآن؟
              </h2>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {AMAN_FIRST_AID.map((scenario) => {
                  const Icon = CASE_ICONS[scenario.id];
                  const isSelected = scenario.id === activeScenario.id;
                  const isCritical = scenario.urgencyLevel === 'critical';

                  return (
                    <button
                      key={scenario.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectScenario(scenario.id)}
                      className={cn(
                        'group flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 p-3 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        isSelected
                          ? 'border-primary bg-primary/[0.06] shadow-xs'
                          : 'border-border bg-card hover:border-primary/40 hover:bg-muted/35',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : isCritical
                              ? 'bg-destructive/10 text-destructive'
                              : 'bg-warning/15 text-warning',
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>

                      <span className="min-w-0 flex-1 text-sm font-extrabold leading-snug text-foreground">
                        {scenario.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <FirstAidDetail
              key={activeScenario.id}
              scenario={activeScenario}
              comfortMode={comfortMode}
              headingRef={detailHeadingRef}
            />
          </div>
        </PageBody>
      </div>
    </MainLayout>
  );
}
