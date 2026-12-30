import type { ReactNode } from 'react'
import MainLayout from '@/Layouts/MainLayout'
import './transit.css'

/** The full-height shell of the studio: `transit-root` is what transit.css themes. */
export default function TransitLayout({ children }: { children: ReactNode }) {
  return (
    <MainLayout>
      <div className="transit-root flex h-full flex-col overflow-hidden">{children}</div>
    </MainLayout>
  )
}
