import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { usePage } from '@inertiajs/react'
import Navbar from './Navbar'
import SiteFooter from './SiteFooter'
import UnblockSyriaNotification from './UnblockSyriaNotification'
import AppCards from './AppCards'
import SavedCopyNotice from './SavedCopyNotice'
import ErrorBoundary from './ErrorBoundary'
import { FocusModeProvider } from '@/Contexts/FocusModeContext'
import { useConsentBannerPending } from '@/Lib/analyticsConsent'
import { gameAppAt } from '@/Lib/gameApps'
import { setPageGame } from '@/Lib/installApp'
import { recordVisit } from '@/Lib/visit'
import { isFullBleed, isInGame, isNavbarSticky, pathnameOf, routeFamily } from '@/Lib/routes'

const DevRoleSwitcher = import.meta.env.DEV
  ? React.lazy(() => import('./DevRoleSwitcher').then((m) => ({ default: m.DevRoleSwitcher })))
  : null

const GameConsentDialog = React.lazy(() => import('./GameConsentDialog'))

export default function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const { url, props: { dev } } = usePage()
  const path = pathnameOf(url)
  // Focus mode (a game hiding the chrome) is owned here because the navbar is a
  // sibling of the page and cannot be hidden from inside it.
  const [focus, setFocusState] = useState(false)
  const setFocus = useCallback((value: boolean) => setFocusState(value), [])
  const focusValue = useMemo(() => ({ focus, setFocus }), [focus, setFocus])
  // Last-visited tracking for the homepage badge (home itself never overwrites).
  useEffect(() => { recordVisit(path); }, [path])
  // A game with an app of its own is what the phone installs from its page.
  useEffect(() => { setPageGame(gameAppAt(path)); }, [path])
  // Reset game focus mode whenever the user navigates to another route, since
  // ConditionalLayout stays mounted persistently across Inertia visits.
  useEffect(() => { setFocusState(false); }, [path])
  // The catalogue decides which pages take the full viewport and which keep
  // the navbar in the flow; the shell only knows its own homepage rule.
  const isHome = path === '/'
  const fullBleed = isFullBleed(path)
  const playing = isInGame(path)
  const allowPrompts = routeFamily(path) !== 'transit' && !fullBleed && !playing && path !== '/aman/qr'
  const asksInGame = useConsentBannerPending() && playing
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
        <SavedCopyNotice />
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
        {/* Keep the camera and other interactive controls clear of promotional prompts. */}
        {allowPrompts && <UnblockSyriaNotification />}
        {/* /notifications shows the install steps itself. */}
        <AppCards path={path} allowed={allowPrompts && !focus && path !== '/notifications'} />
        {asksInGame && (
          <ErrorBoundary resetKey={path} fallback={null}>
            <Suspense fallback={null}>
              <GameConsentDialog />
            </Suspense>
          </ErrorBoundary>
        )}
        {DevRoleSwitcher && dev?.enabled && (
          <Suspense fallback={null}>
            <DevRoleSwitcher />
          </Suspense>
        )}
      </div>
    </FocusModeProvider>
  )
}
