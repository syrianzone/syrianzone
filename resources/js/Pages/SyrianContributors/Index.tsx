import type React from "react"
import { useState, useEffect } from "react"
import MainLayout from "@/Layouts/MainLayout"
import { PageBody, PageHeader } from "@/Components/layout"
import { Avatar, AvatarFallback, AvatarImage } from "@/Components/ui/avatar"
import { Card, CardContent } from "@/Components/ui/card"
import { Badge } from "@/Components/ui/badge"
import { Button } from "@/Components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/Components/ui/tabs"
import { Trophy, Medal, Award, Users, Calendar, CalendarDays, Clock, ExternalLink } from "lucide-react"

const GITHUB_SYMBOL_ID = "sz-github-icon"

const GithubSprite = () => (
  <svg width={0} height={0} className="absolute pointer-events-none" aria-hidden="true" focusable="false">
    <symbol
      id={GITHUB_SYMBOL_ID}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </symbol>
  </svg>
)

const GithubIcon = ({ className }: { className?: string }) => (
  <svg className={className} aria-hidden="true" focusable="false">
    <use href={`#${GITHUB_SYMBOL_ID}`} />
  </svg>
)

interface Contributor {
  username: string
  daily_contributions: number
  monthly_contributions: number
  yearly_contributions: number
  total_contributions: number
  avatar_url: string
}

const getRankIcon = (rank: number) => {
  switch (rank) {
    case 1:
      return <Trophy className="w-7 h-7 text-warning" aria-hidden="true" />
    case 2:
      return <Medal className="w-6 h-6 text-muted-foreground" aria-hidden="true" />
    case 3:
      return <Award className="w-6 h-6 text-primary" aria-hidden="true" />
    default:
      return null
  }
}

const getMetricLabel = (metric: keyof Contributor) => {
  switch (metric) {
    case "daily_contributions":
      return "اليوم"
    case "monthly_contributions":
      return "هذا الشهر"
    case "yearly_contributions":
      return "هذا العام"
    case "total_contributions":
      return "الإجمالي"
    default:
      return "المساهمات"
  }
}

const WinnerCard = ({ contributor, metric }: { contributor: Contributor; metric: keyof Contributor }) => {
  return (
    <Card className="border-primary/50 bg-card shadow-sm h-full">
      <CardContent className="p-6 text-center flex flex-col justify-between h-full">
        <div>
          <div className="relative mb-4 inline-block">
            <Avatar className="w-20 h-20 mx-auto border-[3px] border-primary shadow-sm">
              <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
              <AvatarFallback aria-hidden="true" className="text-xl font-bold bg-primary/10 text-primary">
                {contributor.username.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="absolute -top-2 -start-2">
              <div className="bg-primary text-primary-foreground rounded-full p-1.5 shadow-sm">
                <Trophy className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
          </div>
          <h3 className="font-display text-xl font-extrabold text-foreground mb-2 truncate">{contributor.username}</h3>
          <Badge variant="secondary" className="mb-3 px-3 py-1 text-xs">🏆 المتصدر الأول</Badge>

          <div className="bg-muted/40 rounded-lg p-3 mb-4">
            <div className="font-display text-3xl font-extrabold text-primary tabular-nums mb-0.5">{contributor[metric]}</div>
            <div className="text-xs text-muted-foreground">{getMetricLabel(metric)}</div>
          </div>
        </div>

        <Button asChild className="w-full font-semibold">
          <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
            <GithubIcon className="w-4 h-4 me-2" />
            زيارة الملف الشخصي
            <ExternalLink className="w-3 h-3 ms-2" aria-hidden="true" />
          </a>
        </Button>
      </CardContent>
    </Card>
  )
}

const TopThreeCard = ({
  contributors,
  metric,
}: {
  contributors: Contributor[]
  metric: keyof Contributor
}) => {
  const sortedContributors = contributors.toSorted((a, b) => (b[metric] as number) - (a[metric] as number))
  const winner = sortedContributors[0]
  const runnerUps = sortedContributors.slice(1, 3)

  if (!winner) return null

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 items-stretch">
      <WinnerCard contributor={winner} metric={metric} />

      {runnerUps.map((contributor, index) => (
        <Card
          key={contributor.username}
          className="border-border bg-card transition-colors hover:border-primary/40 h-full"
        >
          <CardContent className="p-6 text-center flex flex-col justify-between h-full">
            <div>
              <div className="relative mb-4 inline-block">
                <Avatar className="w-20 h-20 mx-auto border-2 border-border">
                  <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
                  <AvatarFallback aria-hidden="true" className="text-lg font-semibold">
                    {contributor.username.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="absolute -top-2 -start-2">{getRankIcon(index + 2)}</div>
              </div>
              <h3 className="font-display font-bold text-xl mb-2 text-foreground truncate">{contributor.username}</h3>
              <Badge variant="secondary" className="mb-3 px-3 py-1 text-xs">
                المركز {index === 0 ? "الثاني" : "الثالث"}
              </Badge>
              <div className="bg-muted/40 rounded-lg p-3 mb-4">
                <div className="font-display text-2xl font-extrabold text-foreground tabular-nums mb-0.5">{contributor[metric]}</div>
                <div className="text-xs text-muted-foreground">مساهمة · {getMetricLabel(metric)}</div>
              </div>
            </div>
            <Button asChild variant="outline" className="w-full">
              <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
                <GithubIcon className="w-4 h-4 me-2" />
                الملف الشخصي
                <ExternalLink className="w-3 h-3 ms-2" aria-hidden="true" />
              </a>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

const ContributorsList = ({
  contributors,
  metric,
  headingId,
}: {
  contributors: Contributor[]
  metric: keyof Contributor
  headingId: string
}) => {
  const sortedContributors = contributors.toSorted((a, b) => (b[metric] as number) - (a[metric] as number)).slice(3)

  if (sortedContributors.length === 0) {
    return null
  }

  return (
    <section aria-labelledby={headingId} className="space-y-4 border-t border-border pt-6">
      <h2 id={headingId} className="text-xl font-bold text-foreground">باقي المساهمين</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {sortedContributors.map((contributor, index) => (
          <div
            key={contributor.username}
            className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-3 transition-colors hover:border-primary/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-sm font-bold text-muted-foreground w-9 shrink-0 tabular-nums">#{index + 4}</span>
              <Avatar className="w-10 h-10 shrink-0">
                <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
                <AvatarFallback aria-hidden="true" className="text-xs">{contributor.username.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-foreground truncate">{contributor.username}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {contributor[metric]} مساهمة
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={`الملف الشخصي لـ ${contributor.username} على GitHub`}
            >
              <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
                <GithubIcon className="w-4 h-4" />
              </a>
            </Button>
          </div>
        ))}
      </div>
    </section>
  )
}

const PAGE_HEADING = "أفضل المساهمين في GitHub"

type PeriodTab = "daily" | "monthly" | "yearly" | "total"

const PERIOD_META: Record<PeriodTab, { title: string; icon: React.ReactNode }> = {
  daily: { title: "أفضل المساهمين اليوم", icon: <Clock className="w-6 h-6 text-info" aria-hidden="true" /> },
  monthly: { title: "أفضل المساهمين هذا الشهر", icon: <CalendarDays className="w-6 h-6 text-success" aria-hidden="true" /> },
  yearly: { title: "أفضل المساهمين هذا العام", icon: <Calendar className="w-6 h-6 text-primary" aria-hidden="true" /> },
  total: { title: "أفضل المساهمين على الإطلاق", icon: <Users className="w-6 h-6 text-warning" aria-hidden="true" /> },
}

export default function SyrianContributorsPage({ contributors: initial = [] }: { contributors?: Contributor[] }) {
  // The list arrives with the page, so it is part of the server-rendered HTML.
  // The browser only refreshes it: at once if the server had nothing to send,
  // and then every hour for a tab left open.
  const [contributors, setContributors] = useState<Contributor[]>(initial)
  const [loading, setLoading] = useState(initial.length === 0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isEagleLogo, setIsEagleLogo] = useState(false)
  const [activeTab, setActiveTab] = useState<PeriodTab>("total")

  useEffect(() => {
    const fetchContributors = async () => {
      try {
        const response = await fetch(`/contributors.json`)
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json()
        if (!Array.isArray(data)) throw new Error('Invalid payload');
        setContributors(data)
        setLoadError(null)
      } catch (error) {
        console.error("Error fetching contributors:", error)
        setLoadError('تعذر تحميل بيانات المساهمين. تحقق من الاتصال وحاول مجدداً.')
      } finally {
        setLoading(false)
      }
    }

    if (initial.length === 0) fetchContributors()

    // A background tab skips the hourly refresh; the next visible tick catches up.
    const interval = setInterval(() => {
      if (!document.hidden) fetchContributors()
    }, 60 * 60 * 1000)
    return () => clearInterval(interval)
  }, [])

  const handleFlagClick = () => {
    setIsEagleLogo(!isEagleLogo)
  }

  if (loading) {
    return (
      <MainLayout>
        <div dir="rtl">
          <PageHeader title={PAGE_HEADING} divider />
          <PageBody className="py-16 text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-base text-muted-foreground">جاري تحميل البيانات...</p>
          </PageBody>
        </div>
      </MainLayout>
    )
  }

  // A failed refresh keeps the list already on screen; the message is only
  // for the case where there is nothing to show at all.
  if (contributors.length === 0) {
    return (
      <MainLayout>
        <div dir="rtl">
          <PageHeader title={PAGE_HEADING} divider />
          <PageBody className="py-16 text-center max-w-md">
            <p className="text-xl text-foreground mb-2">لا توجد بيانات لعرضها حالياً</p>
            <p className="text-muted-foreground mb-4">{loadError ?? 'ملف المساهمين فارغ. حاول مجدداً لاحقاً.'}</p>
            <Button onClick={() => window.location.reload()}>إعادة المحاولة</Button>
          </PageBody>
        </div>
      </MainLayout>
    )
  }

  return (
    <MainLayout>
      <div dir="rtl">
        <GithubSprite />
        <PageHeader
          leading={
            <button
              type="button"
              aria-pressed={isEagleLogo}
              aria-label="إظهار شعار النسر السوري"
              className="flex h-16 w-20 items-center justify-center overflow-hidden rounded-xl border border-border bg-card p-1.5 shadow-xs transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              onClick={handleFlagClick}
            >
              {isEagleLogo ? (
                <img
                  src={"/syid-assets/materials/logo.ai.svg"}
                  alt="النسر السوري"
                  className="h-full w-auto object-contain"
                />
              ) : (
                <img
                  src={"/assets/ar.svg"}
                  alt="علم سوريا"
                  className="h-full w-auto object-contain"
                />
              )}
            </button>
          }
          title={PAGE_HEADING}
          subtitle="الجمهورية العربية السورية"
          description="تكريم المطورين السوريين المساهمين في المصادر المفتوحة"
          actions={
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs">
              <span className="text-muted-foreground">صنع بـ ❤️ بواسطة</span>
              <a
                href="https://github.com/z44d"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-foreground transition-colors hover:text-primary"
              >
                <GithubIcon className="w-3.5 h-3.5" />
                @z44d
              </a>
            </div>
          }
          divider
        />

        <PageBody className="pt-6">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as PeriodTab)}
            dir="rtl"
            className="w-full"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
              <div className="flex items-center gap-2.5">
                {PERIOD_META[activeTab].icon}
                <h2 className="font-display text-2xl font-extrabold text-foreground">
                  {PERIOD_META[activeTab].title}
                </h2>
              </div>
              <TabsList className="grid w-full sm:w-auto grid-cols-4">
                <TabsTrigger value="daily" className="flex items-center justify-center gap-1.5">
                  <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">يومي</span>
                </TabsTrigger>
                <TabsTrigger value="monthly" className="flex items-center justify-center gap-1.5">
                  <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">شهري</span>
                </TabsTrigger>
                <TabsTrigger value="yearly" className="flex items-center justify-center gap-1.5">
                  <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">سنوي</span>
                </TabsTrigger>
                <TabsTrigger value="total" className="flex items-center justify-center gap-1.5">
                  <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">إجمالي</span>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="daily" className="space-y-8">
              <TopThreeCard contributors={contributors} metric="daily_contributions" />
              <ContributorsList contributors={contributors} metric="daily_contributions" headingId="rest-contributors-daily" />
            </TabsContent>

            <TabsContent value="monthly" className="space-y-8">
              <TopThreeCard contributors={contributors} metric="monthly_contributions" />
              <ContributorsList contributors={contributors} metric="monthly_contributions" headingId="rest-contributors-monthly" />
            </TabsContent>

            <TabsContent value="yearly" className="space-y-8">
              <TopThreeCard contributors={contributors} metric="yearly_contributions" />
              <ContributorsList contributors={contributors} metric="yearly_contributions" headingId="rest-contributors-yearly" />
            </TabsContent>

            <TabsContent value="total" className="space-y-8">
              <TopThreeCard contributors={contributors} metric="total_contributions" />
              <ContributorsList contributors={contributors} metric="total_contributions" headingId="rest-contributors-total" />
            </TabsContent>
          </Tabs>
        </PageBody>
      </div>
    </MainLayout>
  )
}
