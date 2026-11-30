import * as React from "react"
import { Toaster as Sonner, toast } from "sonner"
import { useColorScheme } from "@/Lib/theme"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = (props: ToasterProps) => {
  const theme = useColorScheme()

  return (
    <Sonner
      dir="rtl"
      position="bottom-left"
      theme={theme}
      richColors
      closeButton
      // Lifted above the Quran mini player while it is docked on a phone
      // (sonner's defaults are 24px, 16px on mobile, plus the safe area).
      offset={{ bottom: 'calc(24px + var(--sz-mini-player-inset, 0px))' }}
      mobileOffset={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px) + var(--sz-mini-player-inset, 0px))' }}
      className="toaster group font-sans"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-card group-[.toaster]:text-card-foreground group-[.toaster]:border-border group-[.toaster]:shadow-xl group-[.toaster]:rounded-xl p-3.5 text-xs font-semibold",
          description: "group-[.toast]:text-muted-foreground text-xs",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground text-xs",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground text-xs",
        },
      }}
      {...props}
    />
  )
}

export { Toaster, toast }
