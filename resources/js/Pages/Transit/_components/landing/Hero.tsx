import { PageHeader } from '@/Components/layout'
import type { TransitCity } from '@/Domain/transit/types'

interface HeroProps {
  /** The server's city list (`/transit` renders it into the first HTML). */
  cities: TransitCity[]
}

export default function Hero({ cities: allCities }: HeroProps) {
  const cities = allCities.filter((c) => c.status === 'active')
  const readyCities = cities.filter((c) => c.routeCount > 0).length
  const totalRoutes = cities.reduce((sum, c) => sum + (c.routeCount || 0), 0)

  const statsStrip = (
    <div className="flex flex-wrap items-center gap-5 text-sm">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-lg font-bold tabular-nums text-foreground sm:text-xl">
          {readyCities.toLocaleString('ar-SY-u-nu-latn')}
        </span>
        <span className="text-xs font-medium text-muted-foreground">مدن جاهزة</span>
      </div>
      <span className="h-4 w-px bg-border" aria-hidden="true" />
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-lg font-bold tabular-nums text-foreground sm:text-xl">
          {totalRoutes.toLocaleString('ar-SY-u-nu-latn')}
        </span>
        <span className="text-xs font-medium text-muted-foreground">خط سيرفيس</span>
      </div>
    </div>
  )

  return (
    <PageHeader
      title="ترانزيت سوريا"
      description="دليل وخرائط تفاعلية لشبكات وخطوط المواصلات العامة والسرافيس في المدن السورية — يجمعها المجتمع ويحدّثها، ومتاحة للجميع مجاناً."
      footer={statsStrip}
      divider
    />
  )
}
