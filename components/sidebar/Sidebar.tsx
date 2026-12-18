"use client";
import { createContext, useCallback, useContext, useState, ReactNode, useMemo, useEffect, useRef } from 'react';
import { useMaster } from '@/contexts/MasterContext';
import { IS_PRODUCTION } from '@/lib/helpers';
import { useKeyShortcut } from '@/hooks/useKeyShortcut';
import { captureElementAsPngBlob } from '@/components/GTPComponents/chartSnapshotHelpers';
import { useToast } from '@/components/toast/GTPToast';
import { OVERVIEWS_LABEL, toAlternativeNavigation } from './alternativeNavigation';
import { SidebarBookmarksList, SidebarView, SidebarViewToggle } from './SidebarBookmarks';

// Import from the new transform function and navigation data
import { transformNavigationToSidebar } from '@/lib/transform-navigation';
import { navigationItems } from '@/lib/navigation';
import { SidebarLink as SidebarLinkType, SidebarMenuGroup as SidebarMenuGroupType } from '@/lib/transform-navigation';
import { usePathname } from 'next/navigation';
import SidebarItem from './SidebarItem';

type SidebarContextType = {
  isAnimating: boolean;
  setIsAnimating: (animating: boolean) => void;
  activeGroup: string | null;
  setActiveGroup: (label: string | null) => void;
  /** Whether items outside the expanded group are shown in grayscale (toggled with "?") */
  isDimmingEnabled: boolean;
  /** Whether every group is expanded (toggled with "!", i.e. Shift+1) */
  isExpandAll: boolean;
  /** Groups the user collapsed while every group is expanded */
  collapsedGroups: ReadonlySet<string>;
  toggleGroupInExpandAll: (label: string) => void;
};

const SidebarContext = createContext<SidebarContextType | null>(null);

export const useSidebarContext = () => {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebarContext must be used within SidebarProvider');
  }
  return context;
};

// Shift+1 by physical key, so it works on layouts where it doesn't type "!" (e.g. French), plus "!" itself
const isShiftOne = (event: KeyboardEvent) => event.key === '!' || (event.shiftKey && event.code === 'Digit1');

// Shift+2 by physical key: it types "@", '"' or something else depending on the keyboard layout
const isShiftTwo = (event: KeyboardEvent) => event.shiftKey && event.code === 'Digit2';

// Shift+3 by physical key, for the same reason
const isShiftThree = (event: KeyboardEvent) => event.shiftKey && event.code === 'Digit3';

/** Group that Shift+3 shows as a single entry, without its dropdown of pages */
const SHIFT_THREE_COLLAPSED_GROUP = 'Chains';

// Shift+4 by physical key, for the same reason
const isShiftFour = (event: KeyboardEvent) => event.shiftKey && event.code === 'Digit4';

// Shift+5 by physical key, for the same reason
const isShiftFive = (event: KeyboardEvent) => event.shiftKey && event.code === 'Digit5';

/** Names Shift+5 gives these top-level items */
const SHIFT_FIVE_RENAMES: Record<string, string> = {
  Applications: 'Apps',
  'Quick Bites': 'Hot Topics',
};

/** Groups that Shift+2 removes from the side nav until it is pressed again */
const SHIFT_TWO_HIDDEN_GROUPS = new Set(['Blockspace', 'Data Availability']);

export const SidebarProvider = ({ children }: { children: ReactNode }) => {
  const [isAnimating, setIsAnimating] = useState(false);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [isDimmingEnabled, setIsDimmingEnabled] = useState(false);

  // "?" toggles the grayscale treatment of inactive items
  useKeyShortcut('?', () => setIsDimmingEnabled((prev) => !prev));

  const [isExpandAll, setIsExpandAll] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(() => new Set());
  // "!" (Shift+1) expands every group; pressing it again goes back to just the active one
  useKeyShortcut(isShiftOne, () => {
    setIsAnimating(true);
    setIsExpandAll((prev) => !prev);
    setCollapsedGroups(new Set());
    setTimeout(() => setIsAnimating(false), 300);
  });
  const toggleGroupInExpandAll = useCallback((label: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(label)) next.add(label);
      return next;
    });
  }, []);

  return (
    <SidebarContext.Provider value={{ isAnimating, setIsAnimating, activeGroup, setActiveGroup, isDimmingEnabled, isExpandAll, collapsedGroups, toggleGroupInExpandAll }}>
      {children}
    </SidebarContext.Provider>
  );
};

type TooltipContextType = {
  activeTooltipId: string | null;
  setActiveTooltipId: (id: string | null) => void;
};
const TooltipContext = createContext<TooltipContextType | null>(null);
export const useTooltipContext = () => {
  const context = useContext(TooltipContext);
  if (!context) {
    throw new Error('useTooltipContext must be used within a TooltipProvider');
  }
  return context;
};
const TooltipProvider = ({ children }: { children: ReactNode }) => {
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);
  return (
    <TooltipContext.Provider value={{ activeTooltipId, setActiveTooltipId }}>
      {children}
    </TooltipContext.Provider>
  );
};

/** Space above and below the items in the "§" side nav image */
const SIDEBAR_SNAPSHOT_PADDING_PX = 15;

type SidebarProps = {
  isOpen: boolean;
  onClose?: () => void; // Add this prop
};

const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
  const { ChainsNavigationItems, data: master } = useMaster();
  const pathname = usePathname();
  const { setActiveGroup } = useSidebarContext();
  const [hideExtraGroups, setHideExtraGroups] = useState(false);
  useKeyShortcut(isShiftTwo, () => setHideExtraGroups((prev) => !prev));
  const [hideChainsDropdown, setHideChainsDropdown] = useState(false);
  useKeyShortcut(isShiftThree, () => setHideChainsDropdown((prev) => !prev));
  // Shift+4 switches to the alternative layout (see alternativeNavigation.ts)
  const [useAlternativeLayout, setUseAlternativeLayout] = useState(false);
  useKeyShortcut(isShiftFour, () => setUseAlternativeLayout((prev) => !prev));
  const [useAlternativeNames, setUseAlternativeNames] = useState(false);
  useKeyShortcut(isShiftFive, () => setUseAlternativeNames((prev) => !prev));
  // "<" shows a switch at the top between the menu and a list of the user's bookmarks;
  // hiding it again goes back to the menu
  const [showViewToggle, setShowViewToggle] = useState(false);
  const [sidebarView, setSidebarView] = useState<SidebarView>('menu');
  useKeyShortcut('<', () => {
    setShowViewToggle((prev) => !prev);
    setSidebarView('menu');
  });
  const isBookmarksView = showViewToggle && sidebarView === 'bookmarks';
  const navRef = useRef<HTMLElement>(null);
  const initialPathnameRef = useRef<string | null>(pathname);
  const { setActiveTooltipId } = useTooltipContext();

  // Include chains like in the original implementation
  const navigationItemsWithChains = useMemo(() => {
    if (ChainsNavigationItems) {
      const newNavigationItems = [...navigationItems];
      newNavigationItems.splice(2, 0, ChainsNavigationItems);

      // if not production, add the chains rework item
      if(!IS_PRODUCTION) {
        const chainsNavigationItemsCopy = structuredClone(ChainsNavigationItems);

      }

      return newNavigationItems;
    }
    return navigationItems;
  }, [ChainsNavigationItems]);

  // Transform the navigation data to sidebar format
  const sidebarNavigation = useMemo(() => {
    return transformNavigationToSidebar(navigationItemsWithChains, master);
  }, [navigationItemsWithChains, master]);

  // What the side nav shows: the default layout or the Shift+4 one, with the Shift+5 names if on
  const displayedNavigation = useMemo(() => {
    const layout = useAlternativeLayout ? toAlternativeNavigation(sidebarNavigation) : sidebarNavigation;
    if (!useAlternativeNames) return layout;
    return layout.map((item) =>
      item.label in SHIFT_FIVE_RENAMES ? { ...item, label: SHIFT_FIVE_RENAMES[item.label] } : item,
    );
  }, [sidebarNavigation, useAlternativeLayout, useAlternativeNames]);

  useEffect(() => {
    const findActiveGroup = (groups: (SidebarMenuGroupType | any)[]): string | null => {
      for (const item of groups) {
        if (item.type === 'group') {
          // Replicate the special case for Fundamentals on the homepage
          // if (pathname === "/" && item.label === "Fundamentals") {
          //   return item.label;
          // }
          // Check if any child link matches the current path
          const isChildActive = item.children.some(
            (child: any) => child.type.includes('link') && pathname.startsWith(child.href)
          );
          if (isChildActive) {
            return item.label;
          }
        }
      }
      return null;
    };

    // On the initial page load, expand Ethereum when no group owns the current path
    if (pathname !== initialPathnameRef.current) initialPathnameRef.current = null;
    const fallbackGroup = initialPathnameRef.current !== null ? (useAlternativeLayout ? OVERVIEWS_LABEL : "Ethereum") : null;

    const newActiveGroup = findActiveGroup(displayedNavigation) ?? fallbackGroup;
    setActiveGroup(newActiveGroup);

  }, [pathname, displayedNavigation, useAlternativeLayout, setActiveGroup]);

  useEffect(() => {
    const navElement = navRef.current;
    if (!navElement) return;

    const handleScroll = () => {
      // On any scroll event, immediately close the active tooltip.
      setActiveTooltipId(null);
    };

    navElement.addEventListener('scroll', handleScroll);
    return () => {
      navElement.removeEventListener('scroll', handleScroll);
    };
  }, [setActiveTooltipId]);

  useEffect(() => {
    const clearTooltip = () => {
      setActiveTooltipId(null);
    };

    window.addEventListener("blur", clearTooltip);
    window.addEventListener("focus", clearTooltip);
    document.addEventListener("visibilitychange", clearTooltip);

    return () => {
      window.removeEventListener("blur", clearTooltip);
      window.removeEventListener("focus", clearTooltip);
      document.removeEventListener("visibilitychange", clearTooltip);
    };
  }, [setActiveTooltipId]);


  // "§" copies an image of the whole side nav (including the part scrolled out of view) to the clipboard
  const toast = useToast();
  useKeyShortcut('§', () => {
    const nav = navRef.current;
    // Only the side nav that is on screen (the mobile menu has its own instance)
    if (!nav || nav.getClientRects().length === 0) return;

    // Height of the items alone: without the top padding that clears the floating top bar, and
    // without the spacer that only pushes the last items to the bottom of the screen
    const children = Array.from(nav.children) as HTMLElement[];
    const spacer = nav.querySelector<HTMLElement>(':scope > [data-sidebar-spacer]');
    const itemsHeight =
      children[children.length - 1].getBoundingClientRect().bottom -
      children[0].getBoundingClientRect().top -
      (spacer?.offsetHeight ?? 0);
    const width = nav.offsetWidth;
    const height = SIDEBAR_SNAPSHOT_PADDING_PX * 2 + itemsHeight;

    const png = captureElementAsPngBlob(nav, {
      width,
      height,
      style: {
        height: `${height}px`,
        maxHeight: 'none',
        overflow: 'visible',
        paddingTop: `${SIDEBAR_SNAPSHOT_PADDING_PX}px`,
        paddingBottom: `${SIDEBAR_SNAPSHOT_PADDING_PX}px`,
      },
    }).then((blob) => {
      if (!blob) throw new Error('Side nav snapshot failed');
      return blob;
    });

    // ClipboardItem gets the pending image so the write still counts as part of the key press (Safari)
    navigator.clipboard
      .write([new ClipboardItem({ 'image/png': png })])
      .then(() => toast.addToast({ title: 'Copied', message: 'Image of the side nav copied to your clipboard.', type: 'success' }))
      .catch((error) => {
        console.error('[sidebar] copy image failed:', error);
        toast.addToast({ title: 'Error', message: 'Could not copy an image of the side nav.', type: 'error' });
      });
  });

  // Debug: collect all items with isNew=true
  const debugNewItems = useMemo(() => {
    const items: { label: string; type: string; level: string }[] = [];

    sidebarNavigation.forEach((item) => {
      if (item.isNew) {
        items.push({ label: item.label, type: item.type, level: 'top-level' });
      }
      if (item.type === 'group') {
        (item as SidebarMenuGroupType).children.forEach((child) => {
          if ('isNew' in child && child.isNew) {
            items.push({ label: child.label, type: child.type, level: 'sub-item' });
          }
        });
      }
    });

    return items;
  }, [sidebarNavigation]);

  // Shift+2 takes these groups out of the side nav entirely (not just hidden)
  const visibleNavigation = hideExtraGroups
    ? displayedNavigation.filter((item) => !SHIFT_TWO_HIDDEN_GROUPS.has(item.label))
    : displayedNavigation;

  // Everything from the first `spacerBefore` item onwards sits below the spacer.
  const spacerIndex = visibleNavigation.findIndex((item) => item.spacerBefore);
  const itemsAboveSpacer = spacerIndex === -1 ? visibleNavigation : visibleNavigation.slice(0, spacerIndex);
  const itemsBelowSpacer = spacerIndex === -1 ? [] : visibleNavigation.slice(spacerIndex);

  return (
    <div className={`select-none flex flex-col md:flex-1 md:min-h-0 bg-color-bg-default transition-width duration-300 ease-sidebar overflow-x-visible ${isOpen ? 'w-full md:w-[237px]' : 'w-[51px]'}`}>
      {/* nav is the flex column so the spacer between the two lists can absorb
          leftover height. The lists themselves stay block-level, because making
          the items flex items stops their margins collapsing and doubles the
          gap between menu entries. */}
      {/* Top padding: 30px below the top bar (which ends at 84px). A single-row bookmark bar fits in
          there without moving anything; a taller one pushes the items down. */}
      <nav ref={navRef} className="md:pt-[max(114px,calc(85px+var(--gtp-sidebar-bookmark-bar)))] md:flex md:flex-col md:flex-1 md:min-h-0 md:max-h-screen md:pb-[15px] w-full overflow-y-auto overflow-x-clip scrollbar-none">
        {showViewToggle && <SidebarViewToggle view={sidebarView} onChange={setSidebarView} isOpen={isOpen} />}
        {isBookmarksView && <SidebarBookmarksList isOpen={isOpen} onClose={onClose} />}
        {!isBookmarksView && (
        <div className="w-full md:shrink-0 md:space-y-[10px]">
          {itemsAboveSpacer.map((item) => (
            <SidebarItem key={`${item.type}:${item.label}`} item={item as SidebarMenuGroupType | SidebarLinkType}
              isOpen={isOpen}
              onClose={onClose}
              hideChildren={hideChainsDropdown && item.type === 'group' && item.label === SHIFT_THREE_COLLAPSED_GROUP}
            />
          ))}
        </div>
        )}
        {itemsBelowSpacer.length > 0 && !isBookmarksView && (
          <>
            <div data-sidebar-spacer className="md:grow md:shrink-0" />
            <div className="w-full md:shrink-0 md:space-y-[10px]">
              {itemsBelowSpacer.map((item) => (
                <SidebarItem key={`${item.type}:${item.label}`} item={item as SidebarMenuGroupType | SidebarLinkType}
              isOpen={isOpen}
              onClose={onClose}
              hideChildren={hideChainsDropdown && item.type === 'group' && item.label === SHIFT_THREE_COLLAPSED_GROUP}
            />
              ))}
            </div>
          </>
        )}
      </nav>

      {/* Debug panel for isNew items */}
      {!IS_PRODUCTION && (
        <></>
        // <div className="fixed bottom-4 right-4 bg-black/90 text-white p-4 rounded-lg max-w-[400px] max-h-[300px] overflow-auto text-xs font-mono !z-global-search-tooltip">
        //   <div className="font-bold mb-2 text-yellow-400">Debug: Items with isNew=true ({debugNewItems.length})</div>
        //   {debugNewItems.length === 0 ? (
        //     <div className="text-gray-400">No items with isNew=true found</div>
        //   ) : (
        //     <ul className="space-y-1">
        //       {debugNewItems.map((item, idx) => (
        //         <li key={idx} className="flex gap-2">
        //           <span className={item.level === 'top-level' ? 'text-green-400' : 'text-blue-400'}>
        //             [{item.level}]
        //           </span>
        //           <span className="text-gray-400">{item.type}:</span>
        //           <span>{item.label}</span>
        //         </li>
        //       ))}
        //     </ul>
        //   )}
        // </div>
      )}
    </div>
  );
};

// The main export now needs to be wrapped in the provider
const SidebarWithProvider = (props: SidebarProps) => (
  <SidebarProvider>
    <TooltipProvider>
      <Sidebar {...props} />
    </TooltipProvider>
  </SidebarProvider>
);

export default SidebarWithProvider;
