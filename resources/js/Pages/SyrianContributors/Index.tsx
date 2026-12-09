import type React from "react"
import { useState, useEffect } from "react"
import MainLayout from "@/Layouts/MainLayout"
import { PageBody, PageHeader } from "@/Components/layout"
import { Avatar, AvatarFallback, AvatarImage } from "@/Components/ui/avatar"
import { Card, CardContent, CardHeader, CardTitle } from "@/Components/ui/card"
import { Badge } from "@/Components/ui/badge"
import { Button } from "@/Components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/Components/ui/tabs"
import { Trophy, Medal, Award, Users, Calendar, CalendarDays, Clock, ExternalLink } from "lucide-react"
import { Github } from "@/Components/ui/icons"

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

const WinnerCard = ({ contributor, metric }: { contributor: Contributor; metric: keyof Contributor }) => {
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

  return (
    <div className="relative max-w-md w-full mx-auto">
      <Card className="border-primary/40 bg-card shadow-sm">
        <CardContent className="p-6 text-center">
          <div className="relative mb-4 inline-block">
            <Avatar className="w-24 h-24 mx-auto border-[3px] border-primary shadow-sm">
              <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
              <AvatarFallback aria-hidden="true" className="text-xl font-bold bg-primary/10 text-primary">
                {contributor.username.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="absolute -top-2 -start-2">
              <div className="bg-primary text-primary-foreground rounded-full p-2 shadow-sm">
                <Trophy className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>
          </div>
          <h3 className="font-display text-2xl font-extrabold text-foreground mb-2">{contributor.username}</h3>
          <Badge variant="secondary" className="mb-3 px-3 py-1 text-sm">🏆 المتصدر الأول</Badge>

          <div className="bg-muted/40 rounded-lg p-4 mb-4 border border-border">
            <div className="font-display text-3xl font-extrabold text-primary tabular-nums mb-1">{contributor[metric]}</div>
            <div className="text-sm text-muted-foreground">{getMetricLabel(metric)}</div>
          </div>

          <Button asChild className="w-full font-semibold">
            <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
              <Github className="w-4 h-4 me-2" aria-hidden="true" />
              زيارة الملف الشخصي
              <ExternalLink className="w-3 h-3 ms-2" aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

const TopThreeCard = ({
  contributors,
  title,
  metric,
  icon,
}: {
  contributors: Contributor[]
  title: string
  metric: keyof Contributor
  icon: React.ReactNode
}) => {
  const sortedContributors = contributors.toSorted((a, b) => (b[metric] as number) - (a[metric] as number))
  const winner = sortedContributors[0]
  const runnerUps = sortedContributors.slice(1, 3)

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        {icon}
        <h2 className="font-display text-2xl font-extrabold text-foreground">
          {title}
        </h2>
      </div>

      <div className="flex justify-center">
        <WinnerCard contributor={winner} metric={metric} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl mx-auto">
        {runnerUps.map((contributor, index) => (
          <Card
            key={contributor.username}
            className="border-border bg-card transition-colors hover:border-primary/40"
          >
            <CardContent className="p-6 text-center">
              <div className="relative mb-4 inline-block">
                <Avatar className="w-20 h-20 mx-auto border-2 border-border">
                  <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
                  <AvatarFallback aria-hidden="true" className="text-lg font-semibold">
                    {contributor.username.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="absolute -top-2 -start-2">{getRankIcon(index + 2)}</div>
              </div>
              <h3 className="font-display font-bold text-xl mb-2 text-foreground">{contributor.username}</h3>
              <Badge variant="secondary" className="mb-4 tabular-nums">
                {contributor[metric]} مساهمة
              </Badge>
              <Button asChild variant="outline" size="sm" className="w-full">
                <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
                  <Github className="w-4 h-4 me-2" aria-hidden="true" />
                  الملف الشخصي
                  <ExternalLink className="w-3 h-3 ms-2" aria-hidden="true" />
                </a>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

const ContributorsList = ({
  contributors,
  metric,
}: {
  contributors: Contributor[]
  metric: keyof Contributor
}) => {
  const sortedContributors = contributors.toSorted((a, b) => (b[metric] as number) - (a[metric] as number)).slice(3)

  if (sortedContributors.length === 0) {
    return null
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-xl text-foreground">باقي المساهمين</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="divide-y divide-border">
          {sortedContributors.map((contributor, index) => (
            <div
              key={contributor.username}
              className="flex items-center justify-between py-3 px-2 rounded-lg hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="text-base font-bold text-muted-foreground w-10 tabular-nums">#{index + 4}</span>
                <Avatar className="w-11 h-11 shrink-0">
                  <AvatarImage src={contributor.avatar_url || "/placeholder.svg"} alt="" />
                  <AvatarFallback aria-hidden="true" className="text-sm">{contributor.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{contributor.username}</p>
                  <Badge variant="outline" className="mt-1 tabular-nums">
                    {contributor[metric]} مساهمة
                  </Badge>
                </div>
              </div>
              <Button asChild
                variant="ghost"
                size="sm"
                aria-label={`الملف الشخصي لـ ${contributor.username} على GitHub`}
              >
                <a href={`https://github.com/${contributor.username}`} target="_blank" rel="noopener noreferrer">
                  <Github className="w-4 h-4" aria-hidden="true" />
                </a>
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

const PAGE_HEADING = "أفضل المساهمين في GitHub"

export default function SyrianContributorsPage({ contributors: initial = [] }: { contributors?: Contributor[] }) {
  // The list arrives with the page, so it is part of the server-rendered HTML.
  // The browser only refreshes it: at once if the server had nothing to send,
  // and then every hour for a tab left open.
  const [contributors, setContributors] = useState<Contributor[]>(initial)
  const [loading, setLoading] = useState(initial.length === 0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isEagleLogo, setIsEagleLogo] = useState(false)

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
                <Github className="w-3.5 h-3.5" aria-hidden="true" />
                @z44d
              </a>
            </div>
          }
          divider
        />

        <PageBody className="pt-6">
          <Tabs defaultValue="total" dir="rtl" className="w-full">
            <TabsList className="grid w-full grid-cols-4 mb-8 max-w-2xl mx-auto">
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

            <TabsContent value="daily" className="space-y-8">
              <TopThreeCard
                contributors={contributors}
                title="أفضل المساهمين اليوم"
                metric="daily_contributions"
                icon={<Clock className="w-6 h-6 text-info" aria-hidden="true" />}
              />
              <ContributorsList contributors={contributors} metric="daily_contributions" />
            </TabsContent>

            <TabsContent value="monthly" className="space-y-8">
              <TopThreeCard
                contributors={contributors}
                title="أفضل المساهمين هذا الشهر"
                metric="monthly_contributions"
                icon={<CalendarDays className="w-6 h-6 text-success" aria-hidden="true" />}
              />
              <ContributorsList contributors={contributors} metric="monthly_contributions" />
            </TabsContent>

            <TabsContent value="yearly" className="space-y-8">
              <TopThreeCard
                contributors={contributors}
                title="أفضل المساهمين هذا العام"
                metric="yearly_contributions"
                icon={<Calendar className="w-6 h-6 text-primary" aria-hidden="true" />}
              />
              <ContributorsList contributors={contributors} metric="yearly_contributions" />
            </TabsContent>

            <TabsContent value="total" className="space-y-8">
              <TopThreeCard
                contributors={contributors}
                title="أفضل المساهمين على الإطلاق"
                metric="total_contributions"
                icon={<Users className="w-6 h-6 text-warning" aria-hidden="true" />}
              />
              <ContributorsList contributors={contributors} metric="total_contributions" />
            </TabsContent>
          </Tabs>
        </PageBody>
      </div>
    </MainLayout>
  )
}
