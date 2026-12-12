import React, { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import { TutorialOverlay } from '@/components/tutorial/TutorialOverlay'

export { TutorialTarget } from '@/lib/tutorial-targets'

type TutorialContextValue = {
  active: boolean
  start: () => void
  stop: () => void
}

const TutorialContext = createContext<TutorialContextValue>({
  active: false,
  start: () => {},
  stop: () => {},
})

/** Hosts the guided tour. The overlay renders above the whole app while it runs. */
export function TutorialProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const start = useCallback(() => setActive(true), [])
  const stop = useCallback(() => setActive(false), [])
  const value = useMemo(() => ({ active, start, stop }), [active, start, stop])

  return (
    <TutorialContext.Provider value={value}>
      {children}
      {active ? <TutorialOverlay onFinish={stop} /> : null}
    </TutorialContext.Provider>
  )
}

export function useTutorial() {
  return useContext(TutorialContext)
}
