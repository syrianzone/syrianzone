import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { usePage } from '@inertiajs/react'
import Navbar from './Navbar'
import SiteFooter from './SiteFooter'
import UnblockSyriaNotification from './UnblockSyriaNotification'
import ErrorBoundary from './ErrorBoundary'
import { FocusModeProvider } from '@/Contexts/FocusModeContext'
import { useConsentBannerPending } from '@/Lib/analyticsConsent'
import { dueInstallGuide, type InstallGuide } from '@/Lib/installApp'
import { recordVisit } from '@/Lib/visit'
import { isFullBleed, isNavbarSticky, pathnameOf, routeFamily } from '@/Lib/routes'

const DevRoleSwitcher = import.meta.env.DEV
  ? React.lazy(() => import('./DevRoleSwitcher').then((m) => ({ default: m.DevRoleSwitcher })))
  : null

const InstallCard = React.lazy(() => import('./InstallCard'))

/** Loads the install card on phones only, once the consent card is answered. */
function DeferredInstallCard() {
  const consentBannerPending = useConsentBannerPending()
  const [guide, setGuide] = useState<InstallGuide | null>(null)
  const close = useCallback(() => setGuide(null), [])

  useEffect(() => {
    // Asked now, when the site popup asks too, so that only one of them opens.
    if (consentBannerPending || dueInstallGuide() === null) return
    // Asked again when the timer ends: an install can finish during the wait.
    const timer = setTimeout(() => setGuide(dueInstallGuide()), 3000)
    return () => clearTimeout(timer)
  }, [consentBannerPending])

  // Here and not in the card, because an install can also finish while the card loads.
  useEffect(() => {
    window.addEventListener('appinstalled', close)
    return () => window.removeEventListener('appinstalled', close)
  }, [close])

  if (guide === null) return null

  // A card that cannot load, on a lost connection, must not take the page with it.
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <InstallCard guide={guide} onClose={close} />
      </Suspense>
    </ErrorBoundary>
  )
}

export default function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const { url } = usePage()
  const path = pathnameOf(url)
  // Focus mode (a game hiding the chrome) is owned here because the navbar is a
  // sibling of the page and cannot be hidden from inside it.
  const [focus, setFocusState] = useState(false)
  const setFocus = useCallback((value: boolean) => setFocusState(value), [])
  const focusValue = useMemo(() => ({ focus, setFocus }), [focus, setFocus])
  // Last-visited tracking for the homepage badge (home itself never overwrites).
  useEffect(() => { recordVisit(path); }, [path])
  // Reset game focus mode whenever the user navigates to another route, since
  // ConditionalLayout stays mounted persistently across Inertia visits.
  useEffect(() => { setFocusState(false); }, [path])
  // The catalogue decides which pages take the full viewport and which keep
  // the navbar in the flow; the shell only knows its own homepage rule.
  const isHome = path === '/'
  const fullBleed = isFullBleed(path)
  const sticky = !isHome && !fullBleed && isNavbarSticky(path)

  return (
    <FocusModeProvider value={focusValue}>
      <div className={fullBleed ? 'flex flex-col h-dvh overflow-hidden' : 'flex min-h-dvh flex-col'}>
        {!focus && (
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-[200] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg focus:outline-none"
          >
            تجاوز إلى المحتوى
          </a>
        )}
        {!focus && !isHome && <Navbar sticky={sticky} />}
        <main
          id="main-content"
          tabIndex={-1}
          className={
            (fullBleed ? 'flex-1 min-h-0 overflow-hidden ' : 'flex-1 ') + 'focus:outline-none'
          }
        >
          <ErrorBoundary resetKey={path}>
            {children}
          </ErrorBoundary>
        </main>
        {!focus && !fullBleed && <SiteFooter variant={isHome ? 'slim' : 'full'} />}
        {/* The popup and the install card are suppressed on transit and full-bleed interactive apps so they never block controls. */}
        {routeFamily(path) !== 'transit' && !fullBleed && <UnblockSyriaNotification />}
        {/* /notifications shows the install steps itself. */}
        {routeFamily(path) !== 'transit' && !fullBleed && !focus && path !== '/notifications' && <DeferredInstallCard />}
        {DevRoleSwitcher && (
          <Suspense fallback={null}>
            <DevRoleSwitcher />
          </Suspense>
        )}
      </div>
    </FocusModeProvider>
  )
}
