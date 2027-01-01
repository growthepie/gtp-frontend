"use client";
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
interface NavigationContextType {
  previousPath: string | null;
  navigationHistory: string[];
  canGoBack: boolean;
  getPreviousPath: () => string | null;
}

const NavigationContext = createContext<NavigationContextType>({
  previousPath: null,
  navigationHistory: [],
  canGoBack: false,
  getPreviousPath: () => null,
});

export const useNavigation = () => {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation must be used within a NavigationProvider');
  }
  return context;
};

interface NavigationProviderProps {
  children: ReactNode;
}

function restoreAfterLayout(savedScroll: number, retries = 5) {
  if (retries === 0) return;
  requestAnimationFrame(() => {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll >= savedScroll || retries === 1) {
      window.scrollTo(0, savedScroll);
    } else {
      restoreAfterLayout(savedScroll, retries - 1);
    }
  });
}

const MAX_HISTORY = 10;

type HistoryState = {
  entries: string[];
  // position of the current page in entries; anything after it is reachable with "forward"
  index: number;
};

// A new page was opened: it replaces anything that was ahead of the current page.
function pushPath({ entries, index }: HistoryState, path: string): HistoryState {
  const next = [...entries.slice(0, index + 1), path].slice(-MAX_HISTORY);
  return { entries: next, index: next.length - 1 };
}

// The user went back or forward: move to that page instead of adding it again.
function traverseToPath(state: HistoryState, path: string): HistoryState {
  const { entries, index } = state;
  for (let distance = 1; distance < entries.length; distance++) {
    if (entries[index - distance] === path) return { entries, index: index - distance };
    if (entries[index + distance] === path) return { entries, index: index + distance };
  }
  // A page from before this list started (e.g. before a reload), so what precedes it is unknown.
  return { entries: [path], index: 0 };
}

// Path a back/forward is heading to, until that page is shown. Listened for here rather than in an
// effect because popstate listeners run in the order they were added, and the router's (added in
// an effect) can show the new page before later listeners run.
let traversalTarget: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    traversalTarget = window.location.pathname;
  });
}

export function NavigationProvider({ children }: NavigationProviderProps) {
  const [history, setHistory] = useState<HistoryState>({ entries: [], index: -1 });
  const [pathname, setPathname] = useState<string | null>(null);
  const [usedBrowserBackButton, setUsedBrowserBackButton] = useState(false);

  const handlePathChange = useCallback((nextPath: string) => {
    setPathname(nextPath);
  }, []);

  const handleBrowserBackNavigation = useCallback(() => {
    setUsedBrowserBackButton(true);
  }, []);

  useEffect(() => {
    if (!pathname) return;

    const isTraversal = traversalTarget === pathname;
    traversalTarget = null;

    setHistory(prev => {
      if (prev.entries[prev.index] === pathname) {
        return prev;
      }
      return isTraversal ? traverseToPath(prev, pathname) : pushPath(prev, pathname);
    });
  }, [pathname]);

  useEffect(() => {
    if (!pathname) return;

    // scroll position for routes
    const handleScroll = () => {
      const SCROLL_POS_KEY = `scrollPos-${pathname}`;
      const GO_BACK_SCROLL_POS_PATHNAME_KEY = `goBack-scrollPos-pathname`;
      const GO_BACK_SCROLL_POS_PATHNAME = sessionStorage.getItem(GO_BACK_SCROLL_POS_PATHNAME_KEY);
      // console.log("[NavigationContext::handleScroll] Handling scroll", `pathname: ${pathname}, GO_BACK_SCROLL_POS_PATHNAME: ${GO_BACK_SCROLL_POS_PATHNAME}, SCROLL_POS_KEY: ${SCROLL_POS_KEY}`);
      if(GO_BACK_SCROLL_POS_PATHNAME === SCROLL_POS_KEY) {
        // console.log("[NavigationContext::handleScroll] Go back scroll key is the same as the current scroll key, skipping scroll position save", GO_BACK_SCROLL_POS_PATHNAME, SCROLL_POS_KEY);
        return;
      }
      sessionStorage.setItem(SCROLL_POS_KEY, window.scrollY.toString());
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [pathname]);

  useEffect(() => {
    if (!pathname) return;

    // restore scroll position for routes
    const restoreScroll = () => {
      // console.log("[NavigationContext::restoreScroll] Restoring scroll position for route", `pathname: ${pathname}`);
      const GO_BACK_SCROLL_POS_PATHNAME_KEY = `goBack-scrollPos-pathname`;
      const GO_BACK_SCROLL_POS_PATHNAME = sessionStorage.getItem(GO_BACK_SCROLL_POS_PATHNAME_KEY);

      if(GO_BACK_SCROLL_POS_PATHNAME === `scrollPos-${pathname}`) {
        // console.log("[NavigationContext::restoreScroll] (GO_BACK_SCROLL_POS_PATHNAME === `scrollPos-${pathname}`) Restoring scroll position for route", `GO_BACK_SCROLL_POS_PATHNAME: ${GO_BACK_SCROLL_POS_PATHNAME}`);
        const savedScroll = sessionStorage.getItem(GO_BACK_SCROLL_POS_PATHNAME);
        if (!savedScroll) return;
        // console.log("[NavigationContext::restoreScroll] (GO_BACK_SCROLL_POS_PATHNAME === `scrollPos-${pathname}`) Restoring scroll position for route", `savedScroll: ${savedScroll}`);
        restoreAfterLayout(parseInt(savedScroll));

        // remove the goBack-scrollPos-key session storage key
        sessionStorage.removeItem(GO_BACK_SCROLL_POS_PATHNAME_KEY);
        return;
      }

      // check if the user used the browser back button
      if(usedBrowserBackButton) {
        const savedScroll = sessionStorage.getItem(`scrollPos-${pathname}`);
        if (!savedScroll) return;
        // console.log("[NavigationContext::restoreScroll] (USED_BROWSER_BACK_BUTTON) Restoring scroll position for route", `savedScroll: ${savedScroll}`);
        restoreAfterLayout(parseInt(savedScroll));
        sessionStorage.removeItem(GO_BACK_SCROLL_POS_PATHNAME_KEY);
        setUsedBrowserBackButton(false);
        return;
      }

      // console.log("[NavigationContext::restoreScroll] No scroll position for route to restore");
    };
    restoreScroll();
  }, [pathname, usedBrowserBackButton]);

  const navigationHistory = history.entries.slice(0, history.index + 1);
  const canGoBack = history.index > 0;
  const previousPath = canGoBack ? history.entries[history.index - 1] : null;
  const getPreviousPath = () => previousPath;

  const [managerReady, setManagerReady] = useState(false);

  useEffect(() => {
    setManagerReady(true);
  }, []);

  if(!managerReady) {
    return children;
  }

  return (
    <NavigationContext.Provider 
      value={{
        previousPath,
        navigationHistory,
        canGoBack,
        getPreviousPath,
      }}
    >
      {managerReady && (
        <NavigationStateManager 
          onPathChange={handlePathChange}
          onBrowserBackNavigation={handleBrowserBackNavigation}
        />
      )}
      {children}
    </NavigationContext.Provider>
  );
}

interface NavigationStateManagerProps {
  onPathChange: (pathname: string) => void;
  onBrowserBackNavigation: () => void;
}

function NavigationStateManager({ onPathChange, onBrowserBackNavigation }: NavigationStateManagerProps) {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname) {
      onPathChange(pathname);
    }
  }, [pathname, onPathChange]);

  useEffect(() => {
    const handlePopState = () => {
      onBrowserBackNavigation();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [onBrowserBackNavigation]);

  return null;
}