"use client"
import { useMediaQuery } from "usehooks-ts";
import SearchBookmarks from "@/components/bookmarks/SearchBookmarks";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, forwardRef, startTransition } from "react"
import { GrayOverlay } from "../layout/Backgrounds"
import { GTPIcon } from "../layout/GTPIcon"
import { useSearchParams, usePathname } from "next/navigation";
import Icon from "../layout/Icon";
import { Badge, FilterSelectionContainer } from "@/app/(layout)/applications/_components/Search";
import { useMaster } from "@/contexts/MasterContext";
import { navigationItems } from "@/lib/navigation";
import { GTPIconName } from "@/icons/gtp-icon-names";
import { AnimatePresence, motion } from "framer-motion";
import { useProjectsMetadata } from "@/app/(layout)/applications/_contexts/ProjectsMetadataContext";
import Image from "next/image";
import VerticalScrollContainer from "../VerticalScrollContainer";
import Link from "next/link";
import { HeaderButton } from "../layout/HeaderButton";
import { GTPButton, GTP_BUTTON_INTERACTION_CLASSES } from "@/components/GTPComponents/ButtonComponents/GTPButton";
import { debounce } from "lodash";
import { useElementSizeObserver } from "@/hooks/useElementSizeObserver";
import { getAllQuickBites } from "@/lib/quick-bites/quickBites";
import type { InputHTMLAttributes } from 'react';
import { Get_SupportedChainKeys } from "@/lib/chains";
import { IS_DEVELOPMENT, IS_PREVIEW, IS_PRODUCTION } from "@/lib/helpers";
import useSWR from "swr";
import { ApplicationsURLs, MasterURL } from "@/lib/urls";
import { MasterResponse } from "@/types/api/MasterResponse";
import { track } from "@/lib/tracking";
import { getExpandedSearchTermsForBucket, getExcludedGroupLabelsForBucket, getBucketLabelForShortQuery, getNormalSearchTerms, shouldShowSubheadingForShortQuery } from "@/lib/searchExpansions";
import { useUIContext } from "@/contexts/UIContext";
import { isIgnoredChar, isNonEmptyString, normalizeString } from "@/lib/searchNormalize";
import { buildProjectEditHref } from "@/lib/project-edit-intent";

const filterOptions = <T extends { label: unknown }>(options: T[]) =>
  options.filter(option => isNonEmptyString(option.label));

const filterGroups = <T extends { label: unknown; options: { label: unknown }[] }>(groups: T[]) =>
  groups
    .map(group => ({
      ...group,
      options: filterOptions(group.options),
    }))
    .filter(group => isNonEmptyString(group.label) && group.options.length > 0);

const normalizeContractAddressQuery = (str: string | null | undefined) =>
  isNonEmptyString(str) ? str.trim().toLowerCase().replace(/\s+/g, "") : "";

const isContractAddressQuery = (str: string | null | undefined) =>
  /^0x[0-9a-f]{2,}$/i.test(normalizeContractAddressQuery(str));

const isFullContractAddressQuery = (str: string | null | undefined) =>
  /^(0x[0-9a-f]{40}|0x[0-9a-f]{64})$/i.test(normalizeContractAddressQuery(str));

const RECENT_SEARCHES_STORAGE_KEY = "gtp:recent-searches";
const MAX_RECENT_SEARCHES = 5;
const MIN_RECENT_SEARCH_LENGTH = 2;
const RECENT_RESULTS_STORAGE_KEY = "gtp:recent-results";
const MAX_RECENT_RESULTS = 5;

type RecentResultEntry = {
  label: string;
  url: string;
  icon?: string;
  color?: string;
};

type SearchOption = {
  label: string;
  url: string;
  icon: string;
  color?: string;
};

type ContractMappingsResponse = {
  data?: {
    types?: string[];
    data?: unknown[][];
  };
};

function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const deduped: string[] = [];
    for (const entry of parsed) {
      if (!isNonEmptyString(entry)) continue;
      const trimmed = entry.trim();
      if (trimmed.length < MIN_RECENT_SEARCH_LENGTH) continue;
      if (deduped.some((item) => normalizeString(item) === normalizeString(trimmed))) continue;
      deduped.push(trimmed);
      if (deduped.length >= MAX_RECENT_SEARCHES) break;
    }

    return deduped;
  } catch {
    return [];
  }
}

function writeRecentSearches(searches: string[]) {
  if (typeof window === "undefined") return;
  const sanitized: string[] = [];

  for (const entry of searches) {
    if (!isNonEmptyString(entry)) continue;
    const trimmed = entry.trim();
    if (trimmed.length < MIN_RECENT_SEARCH_LENGTH) continue;
    if (sanitized.some((item) => normalizeString(item) === normalizeString(trimmed))) continue;
    sanitized.push(trimmed);
    if (sanitized.length >= MAX_RECENT_SEARCHES) break;
  }

  if (sanitized.length === 0) {
    localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
  } else {
    localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(sanitized));
  }
  window.dispatchEvent(new CustomEvent("recentSearchesUpdated"));
}

function saveRecentSearch(query: string) {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length < MIN_RECENT_SEARCH_LENGTH) return;
  const existing = readRecentSearches();
  const next = [
    trimmedQuery,
    ...existing.filter((item) => normalizeString(item) !== normalizeString(trimmedQuery)),
  ].slice(0, MAX_RECENT_SEARCHES);

  writeRecentSearches(next);
}

function readRecentResults(): RecentResultEntry[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(RECENT_RESULTS_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const deduped: RecentResultEntry[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;

      const recentEntry = entry as RecentResultEntry;
      const label = isNonEmptyString(recentEntry.label)
        ? recentEntry.label.trim()
        : "";
      const url = isNonEmptyString(recentEntry.url)
        ? recentEntry.url.trim()
        : "";
      const icon = isNonEmptyString(recentEntry.icon)
        ? recentEntry.icon.trim()
        : undefined;
      const color = isNonEmptyString(recentEntry.color)
        ? recentEntry.color.trim()
        : undefined;

      if (!label || !url) continue;
      if (deduped.some((item) => item.url === url)) continue;

      deduped.push({ label, url, icon, color });
      if (deduped.length >= MAX_RECENT_RESULTS) break;
    }

    return deduped;
  } catch {
    return [];
  }
}

function writeRecentResults(results: RecentResultEntry[]) {
  if (typeof window === "undefined") return;

  const sanitized: RecentResultEntry[] = [];
  for (const entry of results) {
    if (!entry || typeof entry !== "object") continue;

    const label = isNonEmptyString(entry.label) ? entry.label.trim() : "";
    const url = isNonEmptyString(entry.url) ? entry.url.trim() : "";
    if (!label || !url) continue;

    if (sanitized.some((item) => item.url === url)) continue;

    sanitized.push({
      label,
      url,
      icon: isNonEmptyString(entry.icon) ? entry.icon.trim() : undefined,
      color: isNonEmptyString(entry.color) ? entry.color.trim() : undefined,
    });

    if (sanitized.length >= MAX_RECENT_RESULTS) break;
  }

  if (sanitized.length === 0) {
    localStorage.removeItem(RECENT_RESULTS_STORAGE_KEY);
  } else {
    localStorage.setItem(RECENT_RESULTS_STORAGE_KEY, JSON.stringify(sanitized));
  }

  window.dispatchEvent(new CustomEvent("recentResultsUpdated"));
}

function saveRecentResult(result: RecentResultEntry) {
  if (!result || !isNonEmptyString(result.label) || !isNonEmptyString(result.url)) return;

  const sanitizedResult: RecentResultEntry = {
    label: result.label.trim(),
    url: result.url.trim(),
    icon: isNonEmptyString(result.icon) ? result.icon.trim() : undefined,
    color: isNonEmptyString(result.color) ? result.color.trim() : undefined,
  };

  if (!sanitizedResult.label || !sanitizedResult.url) return;

  const existing = readRecentResults();
  const next = [
    sanitizedResult,
    ...existing.filter((item) => item.url !== sanitizedResult.url),
  ].slice(0, MAX_RECENT_RESULTS);

  writeRecentResults(next);
}

const SEARCH_RESULT_CONTEXT_MAX_CHARS = 32;

const buildContextSnippet = (
  text: string,
  matchStart: number,
  matchEnd: number,
  maxChars = SEARCH_RESULT_CONTEXT_MAX_CHARS,
) => {
  const safeStart = Math.max(0, Math.min(matchStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(matchEnd, text.length));
  const match = text.slice(safeStart, safeEnd).trim();
  if (!match) return null;

  const ellipsis = "...";
  const reserved = match.length + ellipsis.length * 2;
  // Keep extra room so the full match segment remains visible in narrow badge widths.
  const visualSafetyBuffer = 4;
  const maxStartChars = Math.max(8, Math.floor(maxChars * 0.5));
  const availableForStart = Math.min(
    Math.max(0, maxChars - reserved - visualSafetyBuffer),
    maxStartChars,
  );
  const startLength = Math.min(safeStart, availableForStart);
  const start = text.slice(0, startLength).trimEnd();

  return {
    start,
    match,
    showMiddleEllipsis: safeStart > start.length,
    showEndEllipsis: safeEnd < text.length,
  };
};

function isTypingInTextField(active: Element | null) {
  if (!active) return false;

  // Native text inputs
  if (active instanceof HTMLInputElement) {
    const type = (active.type || "text").toLowerCase();
    // Treat these as text-like; ignore things like checkbox, radio, button, etc.
    const textLikeTypes = [
      "text",
      "search",
      "email",
      "number",
      "password",
      "tel",
      "url",
    ];
    return textLikeTypes.includes(type);
  }

  if (active instanceof HTMLTextAreaElement) {
    return true;
  }

  const el = active as HTMLElement;

  // Contenteditable regions
  if (el.isContentEditable) {
    return true;
  }

  // ARIA text-like roles
  const role = el.getAttribute("role");
  if (role === "textbox" || role === "searchbox") {
    return true;
  }

  return false;
}

function isGlobalSearchInputElement(active: Element | null) {
  if (!active) return false;
  return (active as HTMLElement).id === "global-search-input";
}

const setDocumentScroll = (showScroll: boolean) => {
  if (showScroll) {
    document.body.classList.add("overflow-y-scroll");
    document.body.classList.remove("!overflow-y-hidden");
  } else {
    document.body.classList.remove("overflow-y-scroll");
    document.body.classList.add("!overflow-y-hidden");
  }
}

export const HeaderSearchButton = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isOpen = searchParams.get("search") === "true";
  const query = searchParams.get("query") || "";
  const isMobile = useMediaQuery("(max-width: 767px)");
  const projectEditMode = useUIContext((state) => state.projectEditMode);

  // read state from url
  const handleOpenSearch = useCallback(() => {
    // get existing query params
    let newSearchParams = new URLSearchParams(window.location.search)

    newSearchParams.set("search", "true");

    // create new url
    let url = `${pathname}?${decodeURIComponent(newSearchParams.toString())}`;

    window.history.replaceState(null, "", url);
    setDocumentScroll(false);
  }, [pathname]);

  const handleCloseSearch = useCallback(() => {
    // get existing query params
    let newSearchParams = new URLSearchParams(window.location.search)

    newSearchParams.delete("search");
    newSearchParams.delete("query");

    // create new url
    let url = `${pathname}?${decodeURIComponent(newSearchParams.toString())}`;

    window.history.replaceState(null, "", url);
    setDocumentScroll(true);
  }, [pathname]);

  const handleClearQuery = useCallback(() => {
    // get existing query params
    let newSearchParams = new URLSearchParams(window.location.search)

    newSearchParams.delete("query");

    // create new url
    let url = `${pathname}?${decodeURIComponent(newSearchParams.toString())}`;

    window.history.replaceState(null, "", url);
  }, [pathname]);


  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      // If the user is typing into any other text-like field, ignore global search shortcuts
      if (isTypingInTextField(activeElement) && !isGlobalSearchInputElement(activeElement)) {
        return;
      }

      // on '/' press, open search if not already open, otherwise close it
      if (e.key === "/") {
        e.preventDefault();
        e.stopPropagation();
        if (isOpen) {
          handleCloseSearch();
        } else {
          handleOpenSearch();
        }
      }

      // Handle ESC when search is open and keyboard navigation is not active
      if (e.key === "Escape" && isOpen) {
        // Check if keyboard navigation is active by looking for selected elements
        const hasSelectedElement = document.querySelector('[data-selected="true"]');
        
        if (!hasSelectedElement) {
          e.preventDefault();
          e.stopPropagation();
          
          if (query !== "") {
            handleClearQuery();
          } else {
            setTimeout(() => {
              handleCloseSearch();
            }, 200);
          }
        }
        // If keyboard navigation is active, let the Filters component handle it
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    }
  }, [handleCloseSearch, handleOpenSearch, isOpen, query, handleClearQuery]);

  // Listen for clear search or close event
  useEffect(() => {
    const handleClearSearchOrClose = () => {
      // In project edit mode, selection actions should fully dismiss the search surface.
      if (projectEditMode) {
        handleCloseSearch();
      } else if (query !== "") {
        handleClearQuery();
      } else {
        setTimeout(() => {
          handleCloseSearch();
        }, 200);
      }
    };

    window.addEventListener('clearSearchOrClose', handleClearSearchOrClose);
    return () => window.removeEventListener('clearSearchOrClose', handleClearSearchOrClose);
  }, [projectEditMode, query, handleClearQuery, handleCloseSearch]);

  if(isMobile){
    return (
      <button className={`cursor-pointer group bg-transparent p-[5px]`} onClick={() => handleOpenSearch()} aria-label="Search" >
        <div className="flex items-center">
          <GTPIcon icon="gtp-search" size="md" />
        </div>
      </button>
    )
  }

  return (
    <HeaderButton size={isMobile ? "md" : "xl"} className={`cursor-pointer group ${isMobile ? "bg-transparent" : "bg-color-bg-medium"}`} onClick={() => handleOpenSearch()} ariaLabel="Search" >
      <div className="flex items-center">
        <GTPIcon icon="gtp-search" size="md" />
        {!isMobile && (
        <div className={`flex items-center justify-end overflow-hidden w-0 group-hover:w-[28px] transition-all duration-200 ${isOpen ? "!w-[28px]" : "w-0"}`}>
          <div className="size-[18px] heading-small-xs rounded-[4px] text-color-bg-medium bg-color-bg-default flex items-center justify-center">/</div>
        </div>
        )}
      </div>
    </HeaderButton>
  )
}

export const SearchComponent = () => {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const isOpen = searchParams.get("search") === "true";
  const [showMore, setShowMore] = useState<{ [key: string]: boolean }>({});
  const projectEditMode = useUIContext((state) => state.projectEditMode);

  const handleCloseSearch = () => {
    // get existing query params
    let newSearchParams = new URLSearchParams(window.location.search)

    newSearchParams.delete("search");
    newSearchParams.delete("query");
    // create new url
    let url = `${pathname}?${decodeURIComponent(newSearchParams.toString())}`;

    window.history.replaceState(null, "", url);
    if (!projectEditMode) setDocumentScroll(true);
  }

  // Handle initial scroll state when page loads with search parameters
  useEffect(() => {
    if (isOpen && !projectEditMode) {
      setDocumentScroll(false);
    }
    return () => {
      if (isOpen && !projectEditMode) {
        setDocumentScroll(true);
      }
    };
  }, [isOpen, projectEditMode]);

  if (!isOpen) return null;

  return (
    <>
      <SearchBar showMore={showMore} setShowMore={setShowMore} />
      {projectEditMode ? (
        <div className="fixed inset-0 z-[105]" onClick={handleCloseSearch} />
      ) : (
        <GrayOverlay onClick={handleCloseSearch} />
      )}
    </>
  )
}

interface SearchBarProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onFocus' | 'onBlur'> {
  showMore?: any;
  setShowMore?: any;
  showSearchContainer?: boolean;
  showFilters?: boolean;
  hideClearButtonOnMobile?: boolean; // Add this prop
  onInputFocus?: () => void;
  onInputBlur?: () => void;
  onFocus?: (event: React.FocusEvent<HTMLInputElement>) => void;
  onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void;
}

const DEFAULT_ANIMATED_PLACEHOLDER_OPTIONS = [
  " Chains",
  " Metrics",
  " Applications",
  " Quick Bites",
  " and more...",
];

// Hook to cycle through animated placeholder options with typewriter effect
const PROJECT_EDIT_PLACEHOLDER_OPTIONS = [
  " a website URL, e.g. https://uniswap.org",
  " a GitHub link, e.g. https://github.com/uniswap",
  " a Twitter link, e.g. https://x.com/uniswap",
  " a project name, e.g. Uniswap",
];

const useAnimatedPlaceholder = (isActive: boolean, masterData?: MasterResponse, isMounted: boolean = false, overrideOptions?: string[]) => {
  const searchbarItems = masterData?.['searchbar_items'] as string[] | undefined;
  const searchbarItemsSignature = Array.isArray(searchbarItems)
    ? searchbarItems.join("|")
    : "";
  const normalizedSearchbarItems = useMemo(() => {
    if (!searchbarItemsSignature) {
      return [];
    }
    return searchbarItemsSignature
      .split("|")
      .map((item) => item.trim())
      .filter(Boolean);
  }, [searchbarItemsSignature]);

  // Get most recent quick bite shortTitle once (memoized to avoid re-checking on each loop)
  const mostRecentQuickBiteTitle = useMemo(() => {
    if (overrideOptions) return null;
    try {
      const allQuickBites = getAllQuickBites()
        .filter(qb => qb.showInMenu !== false && qb.date) // Filter out hidden bites and ones without dates
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()); // Sort by date descending

      if (allQuickBites.length > 0) {
        return ` ${allQuickBites[0].shortTitle}`; // Return shortTitle (same as used in menu items)
      }
    } catch (error) {
      console.error('Error getting most recent quick bite:', error);
    }
    return null;
  }, [overrideOptions]); // Empty deps array - only check once on mount

  const options = useMemo(() => {
    if (overrideOptions) return overrideOptions;
    const searchbarItemsFromMaster = normalizedSearchbarItems;
    let baseOptions: string[];
    if (searchbarItemsFromMaster && searchbarItemsFromMaster.length > 0) {
      baseOptions = searchbarItemsFromMaster.map(item => ` ${item}`);
    } else {
      baseOptions = DEFAULT_ANIMATED_PLACEHOLDER_OPTIONS;
    }

    // Append most recent quick bite title before wrapping back to start
    if (mostRecentQuickBiteTitle) {
      return [...baseOptions, mostRecentQuickBiteTitle];
    }

    return baseOptions;
  }, [normalizedSearchbarItems, mostRecentQuickBiteTitle, overrideOptions]);
  
  const [currentText, setCurrentText] = useState("");
  const currentIndexRef = useRef(0);
  const isDeletingRef = useRef(false);
  const animationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentTextRef = useRef("");
  const prevActiveRef = useRef<boolean>(false);

  // Separate effect to handle reset when transitioning from active to inactive
  useEffect(() => {
    const wasActive = prevActiveRef.current;
    const isCurrentlyActive = isMounted && isActive;
    
    // Only reset when transitioning from active to inactive
    if (wasActive && !isCurrentlyActive) {
      startTransition(() => {
        currentIndexRef.current = 0;
        isDeletingRef.current = false;
        currentTextRef.current = "";
        setCurrentText("");
      });
    }
    
    prevActiveRef.current = isCurrentlyActive;
  }, [isMounted, isActive]);

  const updateCurrentText = useCallback((value: string) => {
    currentTextRef.current = value;
    setCurrentText(value);
  }, []);

  useEffect(() => {
    if (!isMounted || !isActive) {
      return () => {
        if (animationTimeoutRef.current) {
          clearTimeout(animationTimeoutRef.current);
          animationTimeoutRef.current = null;
        }
      };
    }

    if (options.length === 0) {
      startTransition(() => {
        currentTextRef.current = "";
        setCurrentText("");
      });
      currentIndexRef.current = 0;
      isDeletingRef.current = false;
      return () => {
        if (animationTimeoutRef.current) {
          clearTimeout(animationTimeoutRef.current);
          animationTimeoutRef.current = null;
        }
      };
    }

    currentIndexRef.current = 0;
    isDeletingRef.current = false;
    startTransition(() => {
      currentTextRef.current = "";
      setCurrentText("");
    });

    const typingSpeed = 100;
    const deletingSpeed = 70;
    const pauseAfterTyping = 2000;
    const pauseAfterDeleting = 500;

    const runAnimation = () => {
      if (!isMounted || !isActive || options.length === 0) {
        return;
      }

      const safeIndex = options.length > 0 ? currentIndexRef.current % options.length : 0;
      const currentOption = options[safeIndex];
      if (!currentOption) {
        return;
      }

      let delay = typingSpeed;

      if (!isDeletingRef.current) {
        const nextText = currentOption.slice(0, currentTextRef.current.length + 1);
        if (nextText.length <= currentTextRef.current.length) {
          isDeletingRef.current = true;
          delay = pauseAfterTyping;
        } else {
          updateCurrentText(nextText);
          delay = typingSpeed;
        }
      } else {
        if (currentTextRef.current.length > 0) {
          const nextText = currentTextRef.current.slice(0, -1);
          updateCurrentText(nextText);
          delay = deletingSpeed;
        } else {
          isDeletingRef.current = false;
          currentIndexRef.current = (currentIndexRef.current + 1) % Math.max(options.length, 1);
          delay = pauseAfterDeleting;
        }
      }

      animationTimeoutRef.current = setTimeout(runAnimation, delay);
    };

    animationTimeoutRef.current = setTimeout(runAnimation, 0);
    return () => {
      if (animationTimeoutRef.current) {
        clearTimeout(animationTimeoutRef.current);
        animationTimeoutRef.current = null;
      }
    };
  }, [isMounted, isActive, options, updateCurrentText]);

  // Return consistent value during SSR to prevent hydration mismatch
  if (!isMounted) {
    return "Search:";
  }

  return `Search:${currentText}`;
};

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(
  ({ showMore, setShowMore, showSearchContainer=true, showFilters=true, hideClearButtonOnMobile=false, onInputFocus, onInputBlur, onFocus, onBlur, placeholder = "Search: chains, metrics, applications, quick bites and more...", ...rest }, forwardedRef) => {
    // Local ref for internal SearchBar use
    const localInputRef = useRef<HTMLInputElement>(null);

    // Effect to assign the input element to both refs when available
    useEffect(() => {
      // Assign to the local ref
      // This assignment is implicitly handled by React when localInputRef is passed to the input's ref prop.
      // So localInputRef.current will be set.

      // Assign to the forwarded ref
      if (forwardedRef) {
        if (typeof forwardedRef === 'function') {
          forwardedRef(localInputRef.current);
        } else {
          // `forwardedRef` is a RefObject
          // TypeScript might complain here if `current` is readonly.
          // A common workaround is to cast, but ensure this aligns with React's ref handling.
          (forwardedRef as React.MutableRefObject<HTMLInputElement | null>).current = localInputRef.current;
        }
      }
    }, [forwardedRef]); // Re-run if forwardedRef changes (though it usually doesn't for a component instance)

    const { AllChainsByKeys, data: masterData } = useMaster();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const query = searchParams.get("query") || "";
    const [localQuery, setLocalQuery] = useState(query);
    const { totalMatches } = useSearchBuckets();
    const [isFocused, setIsFocused] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    const projectEditMode = useUIContext((state) => state.projectEditMode);
    const searchBarCaptureActive = useUIContext((state) => state.searchBarCaptureActive);
    const captureRef = useRef({ projectEditMode, searchBarCaptureActive });
    useEffect(() => { captureRef.current = { projectEditMode, searchBarCaptureActive }; }, [projectEditMode, searchBarCaptureActive]);

    // Track client-side mount to prevent hydration mismatch
    useEffect(() => {
      setIsMounted(true);
    }, []);

    // Animated placeholder - only animate when input is empty and mounted (hook must always be called)
    const animatedPlaceholder = useAnimatedPlaceholder(
      localQuery.length === 0,
      masterData,
      isMounted,
      projectEditMode ? PROJECT_EDIT_PLACEHOLDER_OPTIONS : undefined,
    );

    const handleInternalFocus = (event: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(true);
      // Call original onFocus if provided for SearchBar's internal logic
      if (onFocus) {
        onFocus(event);
      }
      // Call the new onInputFocus handler passed from GlobalFloatingBar
      if (onInputFocus) {
        onInputFocus();
      }
    };

    const handleInternalBlur = (event: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      // Call original onBlur if provided for SearchBar's internal logic
      if (onBlur) {
        onBlur(event);
      }
      // Call the new onInputBlur handler passed from GlobalFloatingBar
      if (onInputBlur) {
        onInputBlur();
      }
    };

    // True while typed text is waiting on the debounce, i.e. localQuery is newer than the URL
    const hasPendingUrlUpdateRef = useRef(false);

    // Create a debounced version of the search update function
    const debouncedUpdateSearch = useMemo(
      () => debounce((newValue: string, onSettled: () => void) => {
        onSettled();
        const sp = new URLSearchParams(window.location.search);
        const current = sp.get("query") ?? "";
        if (current === newValue) return;
    
        if (newValue) sp.set("query", newValue); else sp.delete("query");
        const next = `${pathname}?${decodeURIComponent(sp.toString())}`;
        const now = `${window.location.pathname}${window.location.search}`;
        if (next !== now) {
          window.history.replaceState(null, "", next);
        }
      }, 100), // you can raise to 100–150ms on mobile to cut churn
      [pathname]
    );

    const scheduleUrlUpdate = (newValue: string) => {
      hasPendingUrlUpdateRef.current = true;
      debouncedUpdateSearch(newValue, () => {
        hasPendingUrlUpdateRef.current = false;
      });
    };

    // Update local query when the URL query changes externally. useSearchParams reports
    // our own replaceState writes late (in a transition), so skip values that are already
    // out of date, otherwise they overwrite whatever was typed since and drop characters.
    useEffect(() => {
      const urlQuery = new URLSearchParams(window.location.search).get("query") ?? "";
      if (hasPendingUrlUpdateRef.current || query !== urlQuery) return;
      setLocalQuery(query);
    }, [query]);

    const queryHasResultsRef = useRef<Record<string, boolean>>({});
    useEffect(() => {
      const currentQuery = query.trim();
      if (!currentQuery) return;
      const normalizedCurrentQuery = normalizeString(currentQuery);
      if (totalMatches > 0) {
        queryHasResultsRef.current[normalizedCurrentQuery] = true;
      } else if (!(normalizedCurrentQuery in queryHasResultsRef.current)) {
        queryHasResultsRef.current[normalizedCurrentQuery] = false;
      }
    }, [query, totalMatches]);

    const hasUserTypedSearchRef = useRef(false);
    const previousQueryRef = useRef(query);
    useEffect(() => {
      const previousQuery = previousQueryRef.current.trim();
      const currentQuery = query.trim();
      const previousQueryHadResults =
        queryHasResultsRef.current[normalizeString(previousQuery)] === true;

      if (previousQuery && !currentQuery && hasUserTypedSearchRef.current && previousQueryHadResults) {
        saveRecentSearch(previousQuery);
        hasUserTypedSearchRef.current = false;
      }
      previousQueryRef.current = query;
    }, [query]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const newValue = input.value;
      const cursorPosition = input.selectionStart;

      // Update local state immediately
      setLocalQuery(newValue);
      if (newValue.trim().length > 0) {
        hasUserTypedSearchRef.current = true;
      }

      // Call the debounced function for URL updates
      scheduleUrlUpdate(newValue);

      // Restore cursor position after React updates the input
      requestAnimationFrame(() => {
        if (localInputRef.current) {
          localInputRef.current.selectionStart = cursorPosition;
          localInputRef.current.selectionEnd = cursorPosition;
        }
      });
    };

    // Cleanup the debounced function on unmount
    useEffect(() => {
      return () => {
        debouncedUpdateSearch.cancel();
        hasPendingUrlUpdateRef.current = false;
      };
    }, [debouncedUpdateSearch]);

    useEffect(() => {
      const handleClearSearchOrClose = () => {
        debouncedUpdateSearch.cancel();
        hasPendingUrlUpdateRef.current = false;
        setLocalQuery("");
        localInputRef.current?.blur();
      };

      window.addEventListener("clearSearchOrClose", handleClearSearchOrClose);
      return () => window.removeEventListener("clearSearchOrClose", handleClearSearchOrClose);
    }, [debouncedUpdateSearch]);

    // on mount, add an event listener for keystrokes. If a alphanumeric key is pressed, focus the input and write the key to the input.
    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        const input = document.getElementById('global-search-input') as HTMLInputElement | null;
        if (!input) return;

        // In project edit mode, only route keystrokes to the search bar when step 0 (capture active)
        if (captureRef.current.projectEditMode && !captureRef.current.searchBarCaptureActive) return;

        // Don't trigger search if modifier keys are pressed (Ctrl, Cmd, Alt, Shift)
        // This prevents interfering with shortcuts like Ctrl+C, Ctrl+V, etc.
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
          return;
        }

        // Don't trigger search for special keys that are used for navigation or other purposes
        const specialKeys = [
          'Tab', 'Escape', 'Enter', 'Backspace', 'Delete',
          'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
          'Home', 'End', 'PageUp', 'PageDown',
          'Insert', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
          'CapsLock', 'NumLock', 'ScrollLock', 'Pause', 'PrintScreen'
        ];
        if (specialKeys.includes(event.key)) {
          return;
        }

        const activeElement = document.activeElement;
        const isGlobalSearchFocused = isGlobalSearchInputElement(activeElement);

        // If the user is currently typing in any other text-like field, don't steal focus
        if (isTypingInTextField(activeElement) && !isGlobalSearchFocused) {
          return;
        }

        const isInputFocused = input.contains(activeElement);
        if (event.key.match(/[a-zA-Z0-9]/) && !isInputFocused) {
          input.focus();
          input.value = event.key;
        }
      };
      
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    if(!showSearchContainer){
      return (
        <div className={`flex w-full flex-col-reverse md:flex-col`}>
            {/* first child: the search bar w/ Icon and input */}
            <div className="flex w-full gap-x-[10px] items-center bg-color-bg-default rounded-[22px] h-[44px] p-[10px]">
              {localQuery.length > 0 ? (
                <div className="flex items-center justify-center w-[24px] h-[24px]">
                  <Icon icon="feather:chevron-down" className="w-[24px] h-[24px]" />
                </div>
              ) : (
                <GTPIcon icon="gtp-search" size="md" />
              )}
              <input
                ref={localInputRef}
                id="global-search-input"
                autoComplete="off"
                spellCheck={false}
                className={`flex-1 h-full bg-transparent text-color-text-primary ${isFocused && localQuery.length === 0 ? 'placeholder-color-text-secondary' : 'placeholder-color-text-primary'} border-none outline-none overflow-x-clip text-md leading-[150%] font-raleway`}
                placeholder={isMounted && localQuery.length === 0 && animatedPlaceholder ? animatedPlaceholder : placeholder}
                value={localQuery}
                onChange={handleSearchChange}
                onFocus={handleInternalFocus}
                onBlur={handleInternalBlur}
              />
              <div className={`absolute flex items-center gap-x-[10px] right-[15px] text-[8px] text-color-text-primary font-medium ${localQuery.length > 0 ? "opacity-100" : "opacity-0 pointer-events-none"} transition-opacity duration-200`}>
                <div className="flex items-center px-[15px] h-[24px] border border-color-bg-medium rounded-full select-none">
                  <div className="text-xxxs text-color-text-primary font-raleway -mb-[1px]">
                    {totalMatches} {totalMatches === 1 ? "result" : "results"}
                  </div>
                </div>
                <div
                  role="button"
                  aria-label="Clear search"
                  className={`hidden sm:hidden md:flex flex-1 items-center justify-center cursor-pointer w-[27px] h-[26px] rounded-full transition-colors duration-200 ${GTP_BUTTON_INTERACTION_CLASSES}`}
                  onClick={(e) => {
                    setLocalQuery("");
                    scheduleUrlUpdate("");
                    e.stopPropagation();
                  }}
                >
                  <svg width="27" height="26" viewBox="0 0 27 26" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="1" y="1" width="25" height="24" rx="12" stroke="url(#paint0_linear_8794_34411)" />
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.7435 17.2426C18.8688 16.1174 19.5009 14.5913 19.5009 13C19.5009 11.4087 18.8688 9.88258 17.7435 8.75736C16.6183 7.63214 15.0922 7 13.5009 7C11.9096 7 10.3835 7.63214 9.25827 8.75736C8.13305 9.88258 7.50091 11.4087 7.50091 13C7.50091 14.5913 8.13305 16.1174 9.25827 17.2426C10.3835 18.3679 11.9096 19 13.5009 19C15.0922 19 16.6183 18.3679 17.7435 17.2426V17.2426ZM12.4402 10.8787C12.2996 10.738 12.1088 10.659 11.9099 10.659C11.711 10.659 11.5202 10.738 11.3796 10.8787C11.2389 11.0193 11.1599 11.2101 11.1599 11.409C11.1599 11.6079 11.2389 11.7987 11.3796 11.9393L12.4402 13L11.3796 14.0607C11.2389 14.2013 11.1599 14.3921 11.1599 14.591C11.1599 14.7899 11.2389 14.9807 11.3796 15.1213C11.5202 15.262 11.711 15.341 11.9099 15.341C12.1088 15.341 12.2996 15.262 12.4402 15.1213L13.5009 14.0607L14.5616 15.1213C14.7022 15.262 14.893 15.341 15.0919 15.341C15.2908 15.341 15.4816 15.262 15.6222 15.1213C15.7629 14.9807 15.8419 14.7899 15.8419 14.591C15.8419 14.3921 15.7629 14.2013 15.6222 14.0607L14.5616 13L15.6222 11.9393C15.7629 11.7987 15.8419 11.6079 15.8419 11.409C15.8419 11.2101 15.7629 11.0193 15.6222 10.8787C15.4816 10.738 15.2908 10.659 15.0919 10.659C14.893 10.659 14.7022 10.738 14.5616 10.8787L13.5009 11.9393L12.4402 10.8787Z" fill="#CDD8D3" />
                    <defs>
                      <linearGradient id="paint0_linear_8794_34411" x1="13.5" y1="1" x2="29.4518" y2="24.361" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#FE5468" />
                        <stop offset="1" stopColor="#FFDF27" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
              </div>
              <div className={`hidden md:flex items-center justify-center size-[18px] rounded-[5px] bg-color-bg-medium pointer-events-none transition-opacity duration-200 ${isFocused || localQuery.length > 0 ? "opacity-0" : "opacity-100"}`}>
                <div className="heading-small-sm text-color-text-primary">/</div>
              </div>
            </div>
            {/* second child: the filter selection container */}
            <div className={`${showFilters ? "hidden md:block" : "hidden"}`}>
              <Filters showMore={showMore} setShowMore={setShowMore} />
            </div>
          </div>
      );
    }

    return (
      <>
        {/* SearchContainer includes the thick border with rounded corners along with the main dark background */}
        <SearchContainer>
          {/* flex-col to make it so the children are stacked vertically */}
          <div className="flex w-full flex-col">
            {/* first child: the search bar w/ Icon and input */}
            <div className="flex w-full gap-x-[10px] items-center bg-color-bg-default rounded-[22px] h-[44px] p-2.5">
              {localQuery.length > 0 ? (
                <div className="flex items-center justify-center w-[24px] h-[24px]">
                  <Icon icon="feather:chevron-down" className="w-[24px] h-[24px]" />
                </div>
              ) : (
                <GTPIcon icon="gtp-search" size="md" />
              )}
              <input
                ref={localInputRef}
                id="global-search-input"
                autoFocus={true}
                autoComplete="off"
                spellCheck={false}
                className={`flex-1 h-full bg-transparent text-white ${isFocused && localQuery.length === 0 ? 'placeholder-color-text-secondary' : 'placeholder-color-text-primary'} border-none outline-none overflow-x-clip text-md leading-[150%] font-raleway`}
                placeholder={isMounted && localQuery.length === 0 && animatedPlaceholder ? animatedPlaceholder : placeholder}
                value={localQuery}
                onChange={handleSearchChange}
                onFocus={handleInternalFocus}
                onBlur={handleInternalBlur}
              />
              <div className={`absolute flex items-center gap-x-[10px] right-[20px] text-[8px] text-color-text-primary font-medium ${localQuery.length > 0 ? "opacity-100" : "opacity-0"} transition-opacity duration-200`}>
                <div className="flex items-center px-[15px] h-[24px] border border-color-text-primary rounded-full select-none">
                  <div className="text-xxxs text-color-text-primary font-raleway -mb-[1px]">
                    {totalMatches} {totalMatches === 1 ? "result" : "results"}
                  </div>
                </div>
                {/* Conditionally hide X button on mobile based on prop */}
                <div
                  role="button"
                  aria-label="Clear search"
                  className={`${hideClearButtonOnMobile ? 'hidden md:flex' : 'flex'} flex-1 items-center justify-center cursor-pointer w-[27px] h-[26px] rounded-full transition-colors duration-200 ${GTP_BUTTON_INTERACTION_CLASSES}`}
                  onClick={(e) => {
                    setLocalQuery("");
                    scheduleUrlUpdate("");
                    e.stopPropagation();
                  }}
                >
                  <svg width="27" height="26" viewBox="0 0 27 26" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="1" y="1" width="25" height="24" rx="12" stroke="url(#paint0_linear_8794_34411)" />
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.7435 17.2426C18.8688 16.1174 19.5009 14.5913 19.5009 13C19.5009 11.4087 18.8688 9.88258 17.7435 8.75736C16.6183 7.63214 15.0922 7 13.5009 7C11.9096 7 10.3835 7.63214 9.25827 8.75736C8.13305 9.88258 7.50091 11.4087 7.50091 13C7.50091 14.5913 8.13305 16.1174 9.25827 17.2426C10.3835 18.3679 11.9096 19 13.5009 19C15.0922 19 16.6183 18.3679 17.7435 17.2426V17.2426ZM12.4402 10.8787C12.2996 10.738 12.1088 10.659 11.9099 10.659C11.711 10.659 11.5202 10.738 11.3796 10.8787C11.2389 11.0193 11.1599 11.2101 11.1599 11.409C11.1599 11.6079 11.2389 11.7987 11.3796 11.9393L12.4402 13L11.3796 14.0607C11.2389 14.2013 11.1599 14.3921 11.1599 14.591C11.1599 14.7899 11.2389 14.9807 11.3796 15.1213C11.5202 15.262 11.711 15.341 11.9099 15.341C12.1088 15.341 12.2996 15.262 12.4402 15.1213L13.5009 14.0607L14.5616 15.1213C14.7022 15.262 14.893 15.341 15.0919 15.341C15.2908 15.341 15.4816 15.262 15.6222 15.1213C15.7629 14.9807 15.8419 14.7899 15.8419 14.591C15.8419 14.3921 15.7629 14.2013 15.6222 14.0607L14.5616 13L15.6222 11.9393C15.7629 11.7987 15.8419 11.6079 15.8419 11.409C15.8419 11.2101 15.7629 11.0193 15.6222 10.8787C15.4816 10.738 15.2908 10.659 15.0919 10.659C14.893 10.659 14.7022 10.738 14.5616 10.8787L13.5009 11.9393L12.4402 10.8787Z" fill="#CDD8D3" />
                    <defs>
                      <linearGradient id="paint0_linear_8794_34411" x1="13.5" y1="1" x2="29.4518" y2="24.361" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#FE5468" />
                        <stop offset="1" stopColor="#FFDF27" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
              </div>
            </div>
            {/* second child: the filter selection container */}
            <Filters showMore={showMore} setShowMore={setShowMore} />
          </div>
        </SearchContainer>
      </>
    )
  }
);

SearchBar.displayName = "SearchBar";

// hook to get search buckets and total matches
export const useSearchBuckets = () => {
  const { AllChainsByKeys, AllChainsByStacks } = useMaster();
  const searchParams = useSearchParams();
  const query = searchParams.get("query")?.trim();
  const { ownerProjectToProjectData } = useProjectsMetadata();

  // Get the master data to check deployment status
  const { data: master } = useSWR<MasterResponse>(MasterURL);
  const shouldSearchContractAddresses = isContractAddressQuery(query);
  const { data: contractMappingsRawData } = useSWR<ContractMappingsResponse>(
    shouldSearchContractAddresses ? ApplicationsURLs.contractMappings : null,
  );

  // search buckets structure
  type SearchBucket = {
    label: string;
    icon: GTPIconName;
    options: SearchOption[];
    groupOptions?: { 
      label: string; 
      options: SearchOption[]
    }[];
  };

  const contractAddressOptions = useMemo<SearchOption[]>(() => {
    if (!shouldSearchContractAddresses || !contractMappingsRawData?.data) {
      return [];
    }

    const { types, data } = contractMappingsRawData.data;
    if (!Array.isArray(types) || !Array.isArray(data)) {
      return [];
    }

    const addressIndex = types.indexOf("address");
    const ownerProjectIndex = types.indexOf("owner_project");
    if (addressIndex === -1 || ownerProjectIndex === -1) {
      return [];
    }

    const normalizedQuery = normalizeContractAddressQuery(query);
    const matches = data
      .map<SearchOption | null>((row) => {
        const address = String(row[addressIndex] ?? "").toLowerCase();
        const ownerProject = String(row[ownerProjectIndex] ?? "");
        if (!address || !ownerProject || !address.includes(normalizedQuery)) {
          return null;
        }

        const project = ownerProjectToProjectData[ownerProject];
        return {
          label: address,
          url: `/applications/${ownerProject}`,
          icon: project?.logo_path
            ? `https://api.growthepie.com/v1/apps/logos/${project.logo_path}`
            : "gtp-labeled",
        };
      })
      .filter((option): option is SearchOption => option !== null);

    if (matches.length === 0 && isFullContractAddressQuery(query)) {
      return [{
        label: `Label ${normalizedQuery}`,
        url: buildProjectEditHref({
          mode: "edit",
          source: "applications-list",
          focus: "contracts",
          start: "contracts",
          address: normalizedQuery,
        }),
        icon: "gtp-label-add",
      }];
    }

    return [
      ...matches.filter(option => option.label === normalizedQuery),
      ...matches.filter(option => option.label !== normalizedQuery && option.label.startsWith(normalizedQuery)),
      ...matches.filter(option => !option.label.startsWith(normalizedQuery)),
    ].slice(0, 20);
  }, [contractMappingsRawData, ownerProjectToProjectData, query, shouldSearchContractAddresses]);

  // first bucket = chains
  const searchBuckets: SearchBucket[] = useMemo(() => {
    // Get supported chain keys based on deployment status
    const supportedChainKeys = master ? Get_SupportedChainKeys(master) : [];
    
    // Get all quick bites for the Quick Bites bucket
    const allQuickBites = getAllQuickBites()
      .filter(quickBite => quickBite.slug !== "test-bite") // Filter out test quick bite
      .filter(quickBite => !IS_PRODUCTION || quickBite.showInMenu !== false) // Hide non-live bites in production
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()); // Newest first
    
    // Get public goods trackers from Quick Bites navigation
    const quickBitesNavItem = navigationItems.find(navItem => navItem.name === "Quick Bites");
    const publicGoodsTrackers = quickBitesNavItem?.options
      .filter(option => option.url?.startsWith("/trackers/"))
      .map(option => ({
        label: option.label,
        url: option.url || "",
        icon: `gtp:${option.icon}`,
        color: undefined
      })) || [];
    
    // Group quick bites by topic for groupOptions (similar to chains by stack)
    const topicMap = new Map<string, typeof allQuickBites>();
    
    allQuickBites.forEach(quickBite => {
      quickBite.topics?.forEach(topic => {
        if (!topicMap.has(topic.name)) {
          topicMap.set(topic.name, []);
        }
        topicMap.get(topic.name)!.push(quickBite);
      });
    });
    
    const quickBitesByTopic = filterGroups(
      Array.from(topicMap.entries()).map(([topicName, quickBites]) => ({
        label: topicName,
        options: quickBites.map(quickBite => ({
          label: quickBite.shortTitle, // Use shortTitle for menu consistency
          url: `/quick-bites/${quickBite.slug}`,
          icon: "gtp-quick-bites",
          color: undefined,
        })),
      })),
    );
    
    // Process navigation items and insert Quick Bites before Blockspace
    const processedNavigationItems = navigationItems
      .filter(navItem => navItem.name !== "Quick Bites")
      .reduce((acc, navItem) => {
        // If this is Blockspace, insert Quick Bites first
        if (navItem.name === "Blockspace") {
          acc.push({
            label: "Quick Bites",
            icon: "gtp-quick-bites",
            options: [
              ...filterOptions(
                allQuickBites.map(quickBite => ({
                  label: quickBite.shortTitle,
                  url: `/quick-bites/${quickBite.slug}`,
                  icon: "gtp-quick-bites",
                  color: undefined,
                })),
              ),
              ...filterOptions(publicGoodsTrackers),
            ],
            groupOptions: quickBitesByTopic // Add topic-based grouping
          });
        }
        
        // Add the current navigation item
        if (navItem.name === "Applications") {
          // Group applications by main_category for groupOptions
          const categoryMap = new Map<string, typeof ownerProjectToProjectData[string][]>();
          
          Object.entries(ownerProjectToProjectData)
            .filter(([owner, project]) => project.on_apps_page && project.main_category)
            .forEach(([owner, project]) => {
              const category = project.main_category;
              if (category) { // Type guard for null check
                if (!categoryMap.has(category)) {
                  categoryMap.set(category, []);
                }
                categoryMap.get(category)!.push(project);
              }
            });
          
          // Group applications by sub_category for groupOptions
          const subCategoryMap = new Map<string, typeof ownerProjectToProjectData[string][]>();
          
          Object.entries(ownerProjectToProjectData)
            .filter(([owner, project]) => project.on_apps_page && project.sub_categories && project.sub_categories.length > 0)
            .forEach(([owner, project]) => {
              // Handle both sub_categories array and sub_category single value
              const subCategories = project.sub_categories || (project.sub_category ? [project.sub_category] : []);
              
              subCategories.forEach(subCategory => {
                if (subCategory) { // Type guard for null check
                  if (!subCategoryMap.has(subCategory)) {
                    subCategoryMap.set(subCategory, []);
                  }
                  // Only add if not already in this subcategory's list (avoid duplicates)
                  if (!subCategoryMap.get(subCategory)!.some(p => p.owner_project === project.owner_project)) {
                    subCategoryMap.get(subCategory)!.push(project);
                  }
                }
              });
            });
          
          // Get category labels from master data
          const applicationsByCategory = filterGroups(
            Array.from(categoryMap.entries()).map(([categoryKey, projects]) => {
              // Get category label from master data, fallback to categoryKey if not found
              const categoryLabel = master?.blockspace_categories?.main_categories?.[categoryKey] || categoryKey;
              
              return {
                label: categoryLabel,
                categoryKey: categoryKey, // Store the category key for URL navigation
                options: projects.map(project => ({
                  label: project.display_name,
                  url: `/applications/${project.owner_project}`,
                  icon: project.logo_path 
                    ? `https://api.growthepie.com/v1/apps/logos/${project.logo_path}`
                    : "gtp-project-monochrome",
                  color: undefined
                })),
              };
            }),
          );
          
          // Get subcategory labels from master data
          const applicationsBySubCategory = filterGroups(
            Array.from(subCategoryMap.entries()).map(([subCategoryKey, projects]) => {
              // Get subcategory label from master data, fallback to subCategoryKey if not found
              const subCategoryLabel = master?.blockspace_categories?.sub_categories?.[subCategoryKey] || subCategoryKey;
              
              return {
                label: subCategoryLabel,
                options: projects.map(project => ({
                  label: project.display_name,
                  url: `/applications/${project.owner_project}`,
                  icon: project.logo_path 
                    ? `https://api.growthepie.com/v1/apps/logos/${project.logo_path}`
                    : "gtp-project-monochrome",
                  color: undefined
                })),
              };
            }),
          );
          
          // Combine main categories and subcategories
          const allApplicationGroups = [...applicationsByCategory, ...applicationsBySubCategory];
          
          acc.push({
            label: navItem.name,
            icon: navItem.icon,
            options: [
              ...filterOptions(
                navItem.options.map(option => ({
                  label: option.label,
                  url: option.url || "",
                  icon: `gtp:${option.icon}`,
                  color: undefined,
                })),
              ),
              ...filterOptions(
                Object.entries(ownerProjectToProjectData)
                  .filter(([owner, project]) => project.on_apps_page)
                  .map(([owner, project]) => ({
                    label: project.display_name,
                    url: `/applications/${project.owner_project}`,
                    icon: project.logo_path 
                      ? `https://api.growthepie.com/v1/apps/logos/${project.logo_path}`
                      : "gtp-project-monochrome",
                    color: undefined,
                  })),
              ),
            ],
            groupOptions: allApplicationGroups // Add category and subcategory-based grouping
          });
        } else if (navItem.name === "Blockspace") {
          // Add category-based groupOptions for Blockspace (main categories -> chain overview)
          const blockspaceCategoryGroups = master?.blockspace_categories?.main_categories
            ? filterGroups(
                Object.entries(master.blockspace_categories.main_categories).map(([categoryKey, categoryLabel]) => ({
                  label: categoryLabel,
                  categoryKey: categoryKey,
                  options: [{
                    label: `Chain Overview: ${categoryLabel}`,
                    url: `/blockspace/chain-overview/${categoryKey}`,
                    icon: "gtp-chain",
                    color: undefined,
                  }],
                })),
              )
            : [];
          
          // Add subcategory-based groupOptions for Blockspace (subcategories -> category comparison)
          // Find parent main category for each subcategory via mapping (main_category -> subcategory_keys[])
          const mapping = master?.blockspace_categories?.mapping;
          const getParentCategoryKey = (subKey: string): string | undefined => {
            if (!mapping) return undefined;
            return Object.entries(mapping).find(([, subKeys]) => subKeys?.includes(subKey))?.[0];
          };
          const blockspaceSubCategoryGroups = master?.blockspace_categories?.sub_categories
            ? filterGroups(
                Object.entries(master.blockspace_categories.sub_categories).map(([subCategoryKey, subCategoryLabel]) => {
                  const parentCategoryKey = getParentCategoryKey(subCategoryKey);
                  const url = parentCategoryKey
                    ? `/blockspace/category-comparison?category=${parentCategoryKey}&subcategories=${subCategoryKey}`
                    : `/blockspace/category-comparison?subcategories=${subCategoryKey}`;
                  return {
                    label: subCategoryLabel,
                    subCategoryKey: subCategoryKey,
                    options: [{
                      label: `Category Comparison: ${subCategoryLabel}`,
                      url,
                      icon: "gtp-compare",
                      color: undefined,
                    }],
                  };
                }),
              )
            : [];
          
          // Combine main categories and subcategories
          const allBlockspaceGroups = [...blockspaceCategoryGroups, ...blockspaceSubCategoryGroups];
          
          acc.push({
            label: navItem.name,
            icon: navItem.icon,
            options: filterOptions(
              navItem.options.map(option => ({
                label: option.label,
                url: option.url || "",
                icon: `gtp:${option.icon}`,
                color: undefined,
              })),
            ),
            groupOptions: allBlockspaceGroups
          });
        } else {
          acc.push({
            label: navItem.name,
            icon: navItem.icon,
            options: filterOptions(
              navItem.options.map(option => ({
                label: option.label,
                url: option.url || "",
                icon: `gtp:${option.icon}`,
                color: undefined,
              })),
            ),
          });
        }
        
        return acc;
      }, [] as SearchBucket[]);

    return [
      {
        label: "Chains",
        icon: "gtp-chain",
        options: filterOptions(
          Object.entries(AllChainsByKeys)
            .filter(([key]) => key !== "all_l2s" && key !== "multiple")
            // Add production check filter here
            .filter(([key]) => supportedChainKeys.includes(key))
            .map(([_, chain]) => ({
              label: chain.label,
              url: `/chains/${chain.urlKey}`,
              icon: `gtp:${chain.urlKey}-logo-monochrome`,
              color: chain.colors.dark[0],
            })),
        ),
        groupOptions: Object.entries(AllChainsByStacks)
          .map(([bucket, chains]) => ({
            label: bucket,
            options: chains
              // Add production check filter here for stack chains
              .filter(chain => {
                const chainKey = Object.keys(AllChainsByKeys).find(key => 
                  AllChainsByKeys[key].urlKey === chain.url_key
                );
                return chainKey && supportedChainKeys.includes(chainKey);
              })
              .map(chain => ({
                label: chain.name,
                url: `/chains/${chain.url_key}`,
                icon: `gtp:${chain.url_key}-logo-monochrome`,
                color: chain.colors.dark[0]
              })),
          }))
          // Filter out empty stack groups + invalid labels
          .map(group => ({
            ...group,
            options: filterOptions(group.options),
          }))
          .filter(group => isNonEmptyString(group.label) && group.options.length > 0)
      },
      ...(contractAddressOptions.length > 0
        ? [{
            label: "Contract Addresses",
            icon: "gtp-labeled" as GTPIconName,
            options: contractAddressOptions,
          }]
        : []),
      ...processedNavigationItems,
    ];
  }, [AllChainsByKeys, ownerProjectToProjectData, AllChainsByStacks, master, contractAddressOptions]);


  const allFilteredData = useMemo(() => {
    const normalizedQuery = normalizeString(query || "");

    // Check if the query matches at least 40% of a bucket name from the beginning
    let bucketMatch = query ? searchBuckets.find(bucket => {
      const bucketName = normalizeString(bucket.label);
      const searchQuery = normalizeString(query);
  
      // Calculate the minimum length needed (40% of bucket name)
      const minQueryLength = Math.ceil(bucketName.length * 0.4);
  
      // Check if query is long enough and matches from the start
      return searchQuery.length >= minQueryLength &&
        bucketName.startsWith(searchQuery);
    }) : null;
    // Short-query override: e.g. "da" -> full Data Availability bucket (no subheading)
    if (!bucketMatch && query) {
      const shortQueryBucketLabel = getBucketLabelForShortQuery(normalizedQuery);
      if (shortQueryBucketLabel) {
        bucketMatch = searchBuckets.find(b => b.label === shortQueryBucketLabel) ?? null;
      }
    }
  
    // Main option lists: use raw query + normal-search expansions (e.g. tvs/tvl -> total value secured)
    const normalSearchTerms = getNormalSearchTerms(normalizedQuery);
    const regularSearchResults = searchBuckets.map(bucket => {
      const bucketOptions = bucket.options;

      const exactMatches = bucketOptions.filter(option =>
        normalSearchTerms.includes(normalizeString(option.label))
      );

      const startsWithMatches = bucketOptions.filter(option => {
        const lowerLabel = normalizeString(option.label);
        if (normalSearchTerms.includes(lowerLabel)) return false;
        return normalSearchTerms.some(term => lowerLabel.startsWith(term));
      });

      const containsMatches = bucketOptions.filter(option => {
        const lowerLabel = normalizeString(option.label);
        if (normalSearchTerms.includes(lowerLabel)) return false;
        const startsAny = normalSearchTerms.some(term => lowerLabel.startsWith(term));
        if (startsAny) return false;
        return normalSearchTerms.some(term => lowerLabel.includes(term));
      });
  
      const groupOptions = bucket.groupOptions;
      // Expansion only for grouped results (subheading sections), per-bucket config in searchExpansions.ts
      const expandedTermsForBucket = getExpandedSearchTermsForBucket(normalizedQuery, bucket.label);
      const excludedLabelsForBucket = getExcludedGroupLabelsForBucket(normalizedQuery, bucket.label);
      const groupOptionsMatches = groupOptions?.filter(group => {
        const lowerLabel = normalizeString(group.label);
        if (normalizedQuery.length < 3 && !shouldShowSubheadingForShortQuery(normalizedQuery)) return false;
        if (excludedLabelsForBucket.includes(lowerLabel)) return false;
        // For short-query exceptions (e.g. "ai"), match only when label equals the term so we don't hit "chain", "main", etc.
        const matchExpansionExactly = shouldShowSubheadingForShortQuery(normalizedQuery);
        return matchExpansionExactly
          ? expandedTermsForBucket.some(term => lowerLabel === term)
          : expandedTermsForBucket.some(term => lowerLabel.includes(term));
      });
  
      return {
        type: bucket.label,
        icon: bucket.icon,
        filteredData: [...exactMatches, ...startsWithMatches, ...containsMatches],
        filteredGroupData: groupOptionsMatches,
        isBucketMatch: false
      };
    });
  
    // Filter out empty buckets from regular results first
    let filteredRegularResults = regularSearchResults.filter(bucket =>
      bucket.filteredData.length > 0 || (bucket.filteredGroupData && bucket.filteredGroupData.length > 0)
    );
    // For short-query bucket match (e.g. "da" -> Data Availability), show only the single bucket row
    const shortQueryBucketLabel = getBucketLabelForShortQuery(normalizedQuery);
    if (bucketMatch && shortQueryBucketLabel === bucketMatch.label) {
      filteredRegularResults = filteredRegularResults.filter(b => b.type !== bucketMatch.label);
    }
  
    // Sort regular results
    const sortedRegularResults = filteredRegularResults.sort((a, b) => {
      // First, prioritize Chains bucket
      if (a.type === "Chains" && b.type !== "Chains") return -1;
      if (b.type === "Chains" && a.type !== "Chains") return 1;
  
      // For remaining items, maintain the order from processedNavigationItems
      // Find the indices in the original searchBuckets array
      const aIndex = searchBuckets.findIndex(bucket => bucket.label === a.type);
      const bIndex = searchBuckets.findIndex(bucket => bucket.label === b.type);
  
      // If both items are found in searchBuckets, sort by their order
      if (aIndex !== -1 && bIndex !== -1) {
        return aIndex - bIndex;
      }
  
      // If one item is not in searchBuckets, put it last
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
  
      return 0;
    });
  
    // Add bucket match at the end if it exists
    return bucketMatch && bucketMatch.options.length > 0
      ? [...sortedRegularResults, {
        type: `${bucketMatch.label} `,
        icon: bucketMatch.icon,
        filteredData: bucketMatch.options,
        filteredGroupData: null,
        isBucketMatch: true
      }]
      : sortedRegularResults;
  }, [query, searchBuckets]);

  // Calculate total matches for the counter
  const totalMatches = allFilteredData.reduce((total, { filteredData, filteredGroupData }) => {
    let bucketTotal = filteredData.length;
    
    // Add stack results to the count
    if (filteredGroupData && filteredGroupData.length > 0) {
      filteredGroupData.forEach(group => {
        bucketTotal += group.options.length;
      });
    }
    
    return total + bucketTotal;
  }, 0);

  return {
    allFilteredData,
    totalMatches
  }
}

const ADD_MANUALLY_DELAY_SECONDS = 3;

// "Add manually" is gated behind a short countdown when partial matches exist, so
// the user pauses to review them before creating a possible duplicate. With no
// matches at all (delaySeconds <= 0) it's immediately clickable.
const AddManuallyButton = ({ onAdd, delaySeconds = ADD_MANUALLY_DELAY_SECONDS }: { onAdd: () => void; delaySeconds?: number }) => {
  const [remaining, setRemaining] = useState(delaySeconds);

  useEffect(() => {
    if (delaySeconds <= 0) {
      setRemaining(0);
      return;
    }
    setRemaining(delaySeconds);
    const interval = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [delaySeconds]);

  const ready = remaining <= 0;

  return (
    <button
      type="button"
      disabled={!ready}
      aria-disabled={!ready}
      title={ready ? undefined : `Review the matches above first — enabled in ${remaining}s`}
      className={`flex items-center gap-x-[6px] bg-color-bg-medium px-[12px] h-[26px] rounded-[20px] text-xs whitespace-nowrap transition-colors ${
        ready ? "hover:bg-color-ui-hover cursor-pointer" : "opacity-60 cursor-not-allowed"
      }`}
      onClick={() => {
        if (ready) onAdd();
      }}
    >
      {ready ? (
        <Icon icon="feather:edit-2" className="size-[12px] text-color-text-secondary" />
      ) : (
        <span className="flex items-center justify-center size-[14px] rounded-full border border-current text-[9px] font-medium leading-none text-current tabular-nums">
          {remaining}
        </span>
      )}
      Add manually
    </button>
  );
};

const OpacityUnmatchedText = ({
  text,
  query,
  inheritParentColor = false,
  literal = false,
}: {
  text: string;
  query: string;
  /** When true (e.g. stack subheads under ui-hover), before/after use 35% opacity on inherited color instead of text-secondary / text-primary. */
  inheritParentColor?: boolean;
  /**
   * When true, match by plain case-insensitive substring instead of `normalizeString`
   * (no whitespace/punctuation stripping). Use when the caller already derived the
   * exact term that appears verbatim in `text` (e.g. per-field match tokens whose
   * fields normalize differently from global search).
   */
  literal?: boolean;
}) => {
  const spanRef = useRef<HTMLSpanElement>(null);      // Parent span (visible)
  const matchRef = useRef<HTMLSpanElement>(null);     // Match span
  const [isTruncated, setIsTruncated] = useState(false);
  const [matchIsHidden, setMatchIsHidden] = useState(false);

  // Always call hooks before any return
  useEffect(() => {
    if (spanRef.current) {
      setIsTruncated(spanRef.current.scrollWidth > spanRef.current.clientWidth);
    }
  }, [text, query]);

  useEffect(() => {
    if (spanRef.current && matchRef.current) {
      const parentRect = spanRef.current.getBoundingClientRect();
      const matchRect = matchRef.current.getBoundingClientRect();
      const hidden = matchRect.right > parentRect.right;
      setMatchIsHidden(hidden);
    } else {
      setMatchIsHidden(false);
    }
  }, [isTruncated, text, query]);

  if (!query) return <>{text}</>;

  // In literal mode no characters are stripped, so normalization is a plain
  // lowercase and the index mapping below is 1:1.
  const charIgnored = (ch: string) => (literal ? false : isIgnoredChar(ch));

  // Normalize for matching
  const normalizedText = literal ? text.toLowerCase() : normalizeString(text);
  const normalizedQuery = literal ? query.toLowerCase() : normalizeString(query);

  const matchIndex = normalizedText.indexOf(normalizedQuery);

  if (matchIndex === -1) {
    // No match, all faded
    return <span className="opacity-50">{text}</span>;
  }

  // Map normalized match index back to original string indices
  let origStart = 0, normCount = 0;
  while (origStart < text.length && normCount < matchIndex) {
    if (!charIgnored(text[origStart])) normCount++;
    origStart++;
  }

  let origEnd = origStart, normMatchCount = 0;
  while (origEnd < text.length && normMatchCount < normalizedQuery.length) {
    if (!charIgnored(text[origEnd])) normMatchCount++;
    origEnd++;
  }

  const before = text.slice(0, origStart);
  const match = text.slice(origStart, origEnd);
  const after = text.slice(origEnd);
  const contextSnippet = buildContextSnippet(text, origStart, origEnd);
  const shouldUseContextSnippet =
    !!contextSnippet &&
    text.length > SEARCH_RESULT_CONTEXT_MAX_CHARS &&
    matchIndex > Math.floor(SEARCH_RESULT_CONTEXT_MAX_CHARS * 0.45);

  // Render a matched substring with ignored chars (spaces, hyphens, etc.) faded
  // so only the actual letter matches pop visually.
  const fadedSegmentClass = inheritParentColor
    ? "opacity-35"
    : "text-color-text-primary opacity-35";
  const highlightSegmentClass = inheritParentColor
    ? undefined
    : "text-color-text-primary";
  const renderMatchSegments = (matchText: string) => {
    const segments: { text: string; ignored: boolean }[] = [];
    for (let i = 0; i < matchText.length; i++) {
      const char = matchText[i];
      const ignored = charIgnored(char);
      const last = segments[segments.length - 1];
      if (last && last.ignored === ignored) {
        last.text += char;
      } else {
        segments.push({ text: char, ignored });
      }
    }
    return segments.map((seg, i) => (
      <span
        key={i}
        className={seg.ignored ? fadedSegmentClass : highlightSegmentClass}
      >
        {seg.text}
      </span>
    ));
  };

  if (shouldUseContextSnippet && contextSnippet) {
    return (
      <span
        ref={spanRef}
        className={`truncate inline-block max-w-full align-bottom ${
          inheritParentColor ? "" : "text-color-text-secondary"
        }`}
        style={{ position: "relative", ...(inheritParentColor ? { color: "inherit" } : {}) }}
      >
        {contextSnippet.start && (
          <span className={inheritParentColor ? "opacity-50" : undefined}>
            {contextSnippet.start}
          </span>
        )}
        {contextSnippet.showMiddleEllipsis && (
          <span className={inheritParentColor ? "opacity-50" : undefined}>...</span>
        )}
        <span className={inheritParentColor ? undefined : "text-color-text-primary"}>
          {renderMatchSegments(contextSnippet.match)}
        </span>
        {contextSnippet.showEndEllipsis && (
          <span className={inheritParentColor ? "opacity-50" : undefined}>...</span>
        )}
      </span>
    );
  }

  // If the match is hidden, use solid color for parent (and thus ellipsis)
  const parentColorClass = inheritParentColor
    ? ""
    : isTruncated && matchIsHidden
      ? "text-color-text-secondary"
      : "text-color-text-secondary";

  return (
    <>
      {/* Hidden span for measuring full width (not visible) */}
      <span
        style={{
          position: "absolute",
          visibility: "hidden",
          whiteSpace: "nowrap",
          pointerEvents: "none",
          height: 0,
          overflow: "hidden",
        }}
      >
        {text}
      </span>
      {/* Actual rendered text */}
      <span
        ref={spanRef}
        className={`truncate inline-block max-w-full align-bottom ${parentColorClass}`}
        style={{ position: "relative", ...(inheritParentColor ? { color: "inherit" } : {}) }}
      >
        {before && (
          <span
            className={
              inheritParentColor ? "opacity-35" : "text-color-text-primary opacity-35"
            }
          >
            {before}
          </span>
        )}
        <span
          ref={matchRef}
          className={inheritParentColor ? undefined : "text-color-text-primary"}
        >
          {renderMatchSegments(match)}
        </span>
        {after && (
          <span
            className={
              inheritParentColor
                ? "opacity-35"
                : "text-color-text-primary opacity-35"
            }
          >
            {after}
          </span>
        )}
      </span>
    </>
  );
};

// These components remain the same
type SearchBadgeProps = {
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  label: string | React.ReactNode;
  leftIcon?: string;
  leftIconColor?: string;
  rightIcon?: string;
  rightIconColor?: string;
  rightIconSize?: "sm" | "base";
  size?: "sm" | "base";
  className?: string;
  showLabel?: boolean;
  altColoring?: boolean;
};

export const SearchBadge = memo(({
  onClick,
  label,
  leftIcon,
  leftIconColor = "rgb(var(--text-primary))",
  rightIcon,
  rightIconColor = "rgb(var(--ui-hover))",
  rightIconSize = "base",
  size = "base",
  className,
  showLabel = true,
  altColoring = false,
}: SearchBadgeProps) => {
  // This ensures the click handler takes precedence over any parent handlers
  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation(); // Stop event from bubbling to parent elements
    e.preventDefault(); // Prevent any default behaviors
    onClick?.(e); // Call the provided onClick handler
  };

  const getLeftIcon = () => {
    if (!leftIcon) return null;

    // Check if the icon is for Quick Bites results
    if (leftIcon === "gtp-quick-bites") {
      return (
        <div className="flex items-center justify-center w-[15px] h-[15px] pl-[2px]">
          <GTPIcon
            icon="gtp-quick-bites"
            size="sm"
          />
        </div>
      );
    }

    // If the icon is a URL, return an image
    if (leftIcon?.startsWith("http")) {
      return <Image src={leftIcon} alt={label as string} className="rounded-full w-[15px] h-[15px]" width={15} height={15} />;
    }
    
    // Check if it's the specific GTP project monochrome icon
    if (leftIcon === "gtp-project-monochrome") {
      return (
        <div className="flex items-center justify-center w-[15px] h-[15px] pl-[2px]">
          <GTPIcon
            icon={leftIcon as GTPIconName}
            size="sm"
            className="!size-[12px]"
            style={{
              color: "rgb(var(--text-secondary))", // Force the grey color for GTP icons
            }}
          />
        </div>
      );
    }
    
    // Regular Iconify icon
    return (
      <div className="flex items-center justify-center w-[15px] h-[15px]">
        <Icon
          icon={leftIcon}
          className="text-color-text-primary w-[15px] h-[15px]"
          style={{
            color: leftIconColor,
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center ${altColoring ? "bg-color-bg-default" : "bg-color-bg-medium"} hover:bg-color-ui-hover active:bg-color-ui-hover text-xs rounded-full h-[24px] pl-[5px] pr-[10px] gap-x-[4px] ${onClick ? "cursor-pointer" : "cursor-default"} ${className}`}
      onClick={onClick ? handleClick : undefined}
    >
      {getLeftIcon()}
      {showLabel && (
        <div className="text-color-text-primary leading-[150%] pr-0.5 truncate max-w-[185px]">
          {label}
        </div>
      )}
      {rightIcon && (
        <div className="flex items-center justify-center w-[15px] h-[15px]">
          <Icon
            icon={rightIcon}
            className="w-[15px] h-[15px]"
            style={{ color: rightIconColor }}
          />
        </div>
      )}
    </div>
  );
});

SearchBadge.displayName = 'SearchBadge';

// Detect which project form field a query string likely belongs to
const detectProjectQueryField = (q: string): { field: "website" | "main_github" | "twitter" | "display_name"; label: string } => {
  const t = q.trim().toLowerCase();
  if (t.includes("github.com") || t.startsWith("https://github") || t.startsWith("github.com")) {
    return { field: "main_github", label: "GitHub URL" };
  }
  if (t.includes("x.com") || t.includes("twitter.com") || t.startsWith("@")) {
    return { field: "twitter", label: "Twitter / X" };
  }
  if (t.startsWith("http://") || t.startsWith("https://") || t.includes(".xyz") || t.includes(".io") || t.includes(".com") || t.includes(".org") || t.includes(".finance")) {
    return { field: "website", label: "website URL" };
  }
  return { field: "display_name", label: "project name" };
};

const Filters = ({ showMore, setShowMore }: { showMore: { [key: string]: boolean }, setShowMore: React.Dispatch<React.SetStateAction<{ [key: string]: boolean }>> }) => {
  const { AllChainsByKeys, data: masterData } = useMaster();
  const projectEditMode = useUIContext((state) => state.projectEditMode);
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [viewportHeight, setViewportHeight] = useState<number>(0);
  const [keyCoords, setKeyCoords] = useState<{ y: number | null, x: number | null }>({ y: null, x: null });
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [keyPressed, setKeyPressed] = useState('');
  const [forceUpdate, setForceUpdate] = useState(0);
  const [lastBucketIndeces, setLastBucketIndeces] = useState<{ [key: string]: { x: number, y: number } }>({});
  const childRefs = useRef<{ [key: string]: HTMLAnchorElement | HTMLDivElement | null }>({});
  const measurementsRef = useRef<{ [key: string]: DOMRect }>({});
  const focusOutTimeoutRef = useRef<number | null>(null);
  const filtersRootRef = useRef<HTMLDivElement | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [recentResults, setRecentResults] = useState<RecentResultEntry[]>([]);
  const [isSearchInputFocused, setIsSearchInputFocused] = useState(false);

  const searchParams = useSearchParams();
  const pathname = usePathname();
  const query = searchParams.get("query");
  const { allFilteredData, totalMatches } = useSearchBuckets();

  const refreshRecentSearches = useCallback(() => {
    setRecentSearches(readRecentSearches());
  }, []);
  const refreshRecentResults = useCallback(() => {
    setRecentResults(readRecentResults());
  }, []);

  useEffect(() => {
    refreshRecentSearches();
    refreshRecentResults();
    const handleRecentSearchesUpdated = () => {
      refreshRecentSearches();
    };
    const handleRecentResultsUpdated = () => {
      refreshRecentResults();
    };

    window.addEventListener("recentSearchesUpdated", handleRecentSearchesUpdated);
    window.addEventListener("recentResultsUpdated", handleRecentResultsUpdated);
    window.addEventListener("storage", handleRecentSearchesUpdated);
    window.addEventListener("storage", handleRecentResultsUpdated);
    return () => {
      window.removeEventListener("recentSearchesUpdated", handleRecentSearchesUpdated);
      window.removeEventListener("recentResultsUpdated", handleRecentResultsUpdated);
      window.removeEventListener("storage", handleRecentSearchesUpdated);
      window.removeEventListener("storage", handleRecentResultsUpdated);
    };
  }, [refreshRecentResults, refreshRecentSearches]);

  useEffect(() => {
    const updateFocusedState = () => {
      const activeElement = document.activeElement;
      const isInputFocused = isGlobalSearchInputElement(activeElement);
      // Focus on bookmark chips (hover panel) doesn't count as using search
      const isInsideBookmarks = !!activeElement?.closest?.("[data-search-bookmarks]");
      const isInsideFilters =
        !!activeElement &&
        !!filtersRootRef.current &&
        filtersRootRef.current.contains(activeElement) &&
        !isInsideBookmarks;
      setIsSearchInputFocused(isInputFocused || isInsideFilters);
    };

    const handleFocusOut = () => {
      if (focusOutTimeoutRef.current !== null) {
        window.clearTimeout(focusOutTimeoutRef.current);
      }
      // Let onClick handlers run before collapsing recent-search UI on blur.
      focusOutTimeoutRef.current = window.setTimeout(updateFocusedState, 150);
    };

    const handleFocusIn = () => {
      if (focusOutTimeoutRef.current !== null) {
        window.clearTimeout(focusOutTimeoutRef.current);
        focusOutTimeoutRef.current = null;
      }
      updateFocusedState();
    };

    updateFocusedState();
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);
    return () => {
      if (focusOutTimeoutRef.current !== null) {
        window.clearTimeout(focusOutTimeoutRef.current);
      }
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const setQueryValue = useCallback((nextQuery: string) => {
    const trimmed = nextQuery.trim();
    const newSearchParams = new URLSearchParams(window.location.search);
    if (trimmed) {
      newSearchParams.set("query", trimmed);
    } else {
      newSearchParams.delete("query");
    }

    const nextUrl = `${pathname}?${decodeURIComponent(newSearchParams.toString())}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [pathname]);

  const applyRecentSearchToInput = useCallback((recentQuery: string) => {
    const input = document.getElementById("global-search-input") as HTMLInputElement | null;
    if (!input) {
      setQueryValue(recentQuery);
      return;
    }

    input.focus();
    const nativeValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    nativeValueSetter?.call(input, recentQuery);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, [setQueryValue]);

  const handleRecentSearchClick = useCallback((recentQuery: string) => {
    applyRecentSearchToInput(recentQuery);
  }, [applyRecentSearchToInput]);

  const focusGlobalSearchInput = useCallback(() => {
    const input = document.getElementById("global-search-input") as HTMLInputElement | null;
    if (!input) return;
    input.focus();
    setIsSearchInputFocused(true);
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent("recentSearchesUpdated"));
    }
    setRecentSearches([]);
    if (recentResults.length > 0) {
      requestAnimationFrame(() => {
        focusGlobalSearchInput();
      });
    }
  }, [focusGlobalSearchInput, recentResults.length]);

  const handleClearRecentResults = useCallback(() => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(RECENT_RESULTS_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent("recentResultsUpdated"));
    }
    setRecentResults([]);
    if (recentSearches.length > 0) {
      requestAnimationFrame(() => {
        focusGlobalSearchInput();
      });
    }
  }, [focusGlobalSearchInput, recentSearches.length]);

  const handleClearRecentSearchesMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    handleClearRecentSearches();
  }, [handleClearRecentSearches]);

  const handleClearRecentResultsMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    handleClearRecentResults();
  }, [handleClearRecentResults]);

  const getKey = useCallback((label: string, type: string) => {
    return String(`${type}::${label}`);
  }, []);

  const memoizedQuery = useMemo(() => {
    // trim the query
    return normalizeString(query || "");
  }, [query]);
  const showRecentSearches =
    !isMobile &&
    !memoizedQuery &&
    isSearchInputFocused &&
    recentSearches.length > 0;
  const showRecentResults =
    !isMobile &&
    !memoizedQuery &&
    isSearchInputFocused &&
    recentResults.length > 0;
  const showBothRecentSections = showRecentSearches && showRecentResults;
  // Bookmarks only show when the panel is opened by hovering the search bar,
  // i.e. before the search is in use (input not focused, nothing typed).
  // In the "bar" view they are rendered by GlobalSearchBar across the whole top bar instead.
  const bookmarksView = useUIContext((state) => state.bookmarksView);
  const showBookmarks = bookmarksView === "panel" && !isMobile && !memoizedQuery && !isSearchInputFocused;
  // Don't dispatch "clearSearchOrClose" here: its delayed close does a replaceState with the
  // old pathname, which reverts the bookmark navigation. The hover preview closes on navigation.
  const handleBookmarkNavigate = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  useEffect(() => {
    // reset lastBucketIndeces
    setShowMore({});
    setLastBucketIndeces({});
  }, [memoizedQuery, setShowMore]);

  const keyMapping = useMemo(() => {
    const dataMap: string[][] = [[]];
    const newLastBucketIndeces: { [key: string]: { x: number, y: number } } = {};
    let yIndex = 0;

    allFilteredData.forEach(({ type, icon, filteredData, filteredGroupData, isBucketMatch }, bucketIndex) => {
      const isShowMore = showMore[type] && type !== "Applications";
      let localYIndex = 0;

      if (bucketIndex > 0) {
        yIndex++;
        localYIndex = 0;
        dataMap[yIndex] = [];
      }

      let currentRow: string[] = [];
      let lastTop: number | null = null;

      // Process regular chain results
      filteredData.forEach((item, itemIndex) => {
        if (localYIndex > 2 && !isShowMore) {
          return
        };

        const key = getKey(item.label, type);
        const rect = measurementsRef.current[key];
        const itemTop = rect?.top;

        // If measurements aren't available yet, skip this item for now;
        // measurements will be filled by ResizeObserver and keyMapping will
        // recompute when forceUpdate changes.
        if (!rect) {
          return;
        }

        // Original logic for when measurements are available
        if (lastTop === null || itemTop === lastTop) {
          currentRow.push(key);
          if (localYIndex === 2 && !isShowMore) {
            const nextItem = filteredData[itemIndex + 1];
            if (nextItem) {
              const nextItemKey = getKey(nextItem.label, type);
              const nextItemRect = measurementsRef.current[nextItemKey];
              const nextItemTop = nextItemRect?.top;
              const lastYIndex = localYIndex;
              if (nextItemTop !== itemTop) {
                newLastBucketIndeces[key] = { x: currentRow.length - 1, y: lastYIndex };
              };
            }
          }
        } else {
          localYIndex++;
          if (localYIndex > 2 && !isShowMore) return;
          yIndex++;
          dataMap[yIndex] = [];
          currentRow = [key];
        }

        lastTop = itemTop || lastTop;
        dataMap[yIndex] = currentRow;
      });

      // Similar fallback logic for stack results...
      if (filteredGroupData && filteredGroupData.length > 0) {
        filteredGroupData.forEach((group) => {
          const isStackShowMore = showMore[`${group.label}::${type}`];
          
          yIndex++;
          dataMap[yIndex] = [];
          currentRow = [];
          lastTop = null;
          let localStackYIndex = 0;

          group.options.forEach((option, optionIndex) => {
            if (localStackYIndex > 2 && !isStackShowMore) {
              return;
            }

            const key = getKey(option.label, `${group.label}::${type}`);
            const rect = measurementsRef.current[key];
            const itemTop = rect?.top;

            // If measurements aren't available yet, skip this item for now;
            // measurements will be filled by ResizeObserver and keyMapping will
            // recompute when forceUpdate changes.
            if (!rect) {
              return;
            }

            // Original stack logic...
            if (lastTop === null || itemTop === lastTop) {
              currentRow.push(key);
              if (localStackYIndex === 2 && !isStackShowMore) {
                const nextItem = group.options[optionIndex + 1];
                if (nextItem) {
                  const nextItemKey = getKey(nextItem.label, `${group.label}::${type}`);
                  const nextItemRect = measurementsRef.current[nextItemKey];
                  const nextItemTop = nextItemRect?.top;
                  if (nextItemTop !== itemTop) {
                    newLastBucketIndeces[key] = { x: currentRow.length - 1, y: localStackYIndex };
                  }
                }
              }
            } else {
              localStackYIndex++;
              if (localStackYIndex > 2 && !isStackShowMore) return;
              yIndex++;
              dataMap[yIndex] = [];
              currentRow = [key];
            }

            lastTop = itemTop || lastTop;
            dataMap[yIndex] = currentRow;
          });
        });
      }
    });

    setLastBucketIndeces(newLastBucketIndeces);
    return dataMap.filter(arr => arr.length > 0);
  }, [allFilteredData, showMore, measurementsRef, forceUpdate, getKey]);


  // Setup resize observer
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      let hasChanges = false;

      entries.forEach(entry => {
        const element = entry.target as HTMLElement;
        const key = element.getAttribute('data-key');
        if (!key) return;

        const rect = element.getBoundingClientRect();
        const oldRect = measurementsRef.current[key];

        if (!oldRect || oldRect.top !== rect.top || oldRect.left !== rect.left) {
          measurementsRef.current[key] = rect;
          hasChanges = true;
        }
      });

      if (hasChanges) {
        setForceUpdate(prev => prev + 1);
      }
    });

    Object.entries(childRefs.current).forEach(([key, element]) => {
      if (element) {
        element.setAttribute('data-key', key);
        observer.observe(element);
      }
    });

    return () => observer.disconnect();
  }, [allFilteredData]);

  useEffect(() => {
    setKeyCoords({ y: null, x: null });
  }, [memoizedQuery, allFilteredData])

  // Add state to track keyboard-triggered expansions
  const [keyboardExpandedStacks, setKeyboardExpandedStacks] = useState<Set<string>>(new Set());
  
  // Ref to track if a click is from keyboard navigation
  const keyboardClickItemKeyRef = useRef<string | null>(null);

  // Modify the useEffect to only select first item for keyboard-triggered expansions
  useEffect(() => {
    if (memoizedQuery && allFilteredData.length > 0 && keyboardExpandedStacks.size > 0) {
      // Find the first expanded stack and select its first newly revealed result
      for (const expandedStack of keyboardExpandedStacks) {
        // Find the bucket and group that was expanded
        const [groupLabel, bucketType] = expandedStack.split('::');
        
        // Find the bucket in allFilteredData
        const bucket = allFilteredData.find(b => b.type === bucketType);
        if (bucket && bucket.filteredGroupData) {
          // Find the group that was expanded
          const group = bucket.filteredGroupData.find(g => g.label === groupLabel);
          if (group && group.options.length > 9) {
            // Find the position of the first newly revealed result in keyMapping
            // The first 9 results were already visible, so we want the 10th result (index 9)
            const firstNewResult = group.options[9];
            const firstNewResultKey = getKey(firstNewResult.label, `${groupLabel}::${bucketType}`);
            
            // Find this key in the keyMapping
            for (let y = 0; y < keyMapping.length; y++) {
              for (let x = 0; x < keyMapping[y].length; x++) {
                if (keyMapping[y][x] === firstNewResultKey) {
                  setKeyCoords({ x, y });
                  setKeyboardExpandedStacks(new Set()); // Clear the flag
                  return;
                }
              }
            }
          }
        }
      }
    }
  }, [memoizedQuery, allFilteredData, keyboardExpandedStacks, keyMapping, getKey, setKeyCoords]);

  const [hasEnteredKeyboardNav, setHasEnteredKeyboardNav] = useState(false);

  // Add keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!keyMapping.length) return;

      const isCoordsNull = keyCoords.y === null || keyCoords.x === null;
      const currentY = keyCoords.y ?? 0;
      const currentX = keyCoords.x ?? 0;

      if (event.key === 'ArrowUp') {
        if (!hasEnteredKeyboardNav)
          return;
        event.preventDefault();
        if (isCoordsNull) {
          setKeyCoords({ y: 0, x: 0 });
        } else if (currentY !== 0) {
          setKeyCoords({ y: currentY - 1, x: Math.min(currentX, (keyMapping[currentY - 1]?.length || 1) - 1) });
        }else if (currentY === 0) {
          setHasEnteredKeyboardNav(false);
          setKeyCoords({ y: null, x: null });
        }
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHasEnteredKeyboardNav(true);
        if (isCoordsNull) {
          setKeyCoords({ y: 0, x: 0 });
        } else if (currentY !== keyMapping.length - 1) {
          setKeyCoords({ y: currentY + 1, x: Math.min(currentX, (keyMapping[currentY + 1]?.length || 1) - 1) });
        }
      } else if (event.key === 'ArrowLeft') {
        if (!hasEnteredKeyboardNav)
          return;
        event.preventDefault();
        if (isCoordsNull) {
          setKeyCoords({ y: 0, x: 0 });
        } else if (currentX !== 0) {
          setKeyCoords({ y: currentY, x: currentX - 1 });
        }
      } else if (event.key === 'ArrowRight') {
        if (!hasEnteredKeyboardNav)
          return;
        event.preventDefault();
        if (isCoordsNull) {
          setKeyCoords({ y: currentY, x: currentX + 1 });
        } else if (currentX !== keyMapping[currentY].length - 1) {
          setKeyCoords({ y: currentY, x: currentX + 1 });
        }
      } else if (event.key === 'Enter' && !isCoordsNull) {
        event.preventDefault();
        const selectedKey = keyMapping[currentY][currentX];
        const selectedElement = childRefs.current[selectedKey];
        if (selectedElement) {
          // Mark this click as keyboard-triggered
          keyboardClickItemKeyRef.current = selectedKey;
          selectedElement.click();
          // Clear the ref after a short delay to allow the click handler to process it
          setTimeout(() => {
            keyboardClickItemKeyRef.current = null;
          }, 0);
        }
      } else if (event.key === 'Escape') {
        if(hasEnteredKeyboardNav){
          setHasEnteredKeyboardNav(false);
        }
        event.preventDefault();
        event.stopPropagation();
        
        // If keyboard navigation is active, exit it first
        if (!isCoordsNull) {
          setKeyCoords({ y: null, x: null });
          // Dispatch event to focus search input
          window.dispatchEvent(new CustomEvent('focusSearchInput'));
        } else {
          // If no keyboard navigation, dispatch event to handle clear/close
          window.dispatchEvent(new CustomEvent('clearSearchOrClose'));
        }
      }
    };

    if (memoizedQuery && allFilteredData.length > 0) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [keyCoords, keyMapping, memoizedQuery, allFilteredData]);

  const [groupRef, { height: groupHeight }] =
  useElementSizeObserver<HTMLDivElement>();

  // In the Filters component, add a useEffect to recalculate layout after initial render
  useEffect(() => {
    // Force a recalculation of the layout after the initial render
    if (memoizedQuery && allFilteredData.length > 0) {
      // Use a small delay to ensure DOM is ready
      const timer = setTimeout(() => {
        setForceUpdate(prev => prev + 1);
      }, 100);
      
      return () => clearTimeout(timer);
    }
  }, [memoizedQuery, allFilteredData.length]); // Only run when query or data changes

  // Listen for exit keyboard navigation event
  useEffect(() => {
    const handleExitKeyboardNav = () => {
      setKeyCoords({ y: null, x: null });
    };

    window.addEventListener('exitKeyboardNav', handleExitKeyboardNav);
    return () => window.removeEventListener('exitKeyboardNav', handleExitKeyboardNav);
  }, []);

  // Project-edit mode: search the full OSS directory
  const { ownerProjectToProjectData } = useProjectsMetadata();

  // Fetch the full OSS directory when in project-edit mode so every project is searchable,
  // not just those in the filtered apps dataset.
  const { data: ossRawData } = useSWR<{ data: { types: string[]; data: unknown[][] } }>(
    projectEditMode ? "https://api.growthepie.com/v1/labels/projects.json" : null,
  );
  const ossProjects = useMemo(() => {
    if (!ossRawData?.data) return [];
    const { types, data } = ossRawData.data;
    const idx = (f: string) => types.indexOf(f);
    return data
      .map((row) => ({
        owner_project: String(row[idx("owner_project")] ?? ""),
        display_name: String(row[idx("display_name")] ?? row[idx("owner_project")] ?? ""),
        main_github: row[idx("main_github")] != null ? String(row[idx("main_github")]) : null,
        twitter: row[idx("twitter")] != null ? String(row[idx("twitter")]) : null,
        website: row[idx("website")] != null ? String(row[idx("website")]) : null,
        logo_path: row[idx("logo_path")] != null ? String(row[idx("logo_path")]) : null,
      }))
      .filter((p) => !!p.owner_project);
  }, [ossRawData]);

  const editMatches = useMemo(() => {
    if (!projectEditMode || !memoizedQuery || memoizedQuery.length < 2) return [];
    // Raw query preserves hyphens/colons so "omni-network" and "https://" are not mangled by normalizeString
    const qRaw = (query || "").trim().toLowerCase();

    // Normalize a URL to "host/path" for domain-aware matching (strips protocol, www., trailing slash)
    const normalizeForMatch = (value: string): string => {
      const v = value.trim();
      if (!v) return "";
      try {
        const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
        const host = url.hostname.replace(/^www\./i, "").toLowerCase();
        const path = url.pathname.replace(/\/+$/, "").toLowerCase();
        return `${host}${path}`;
      } catch {
        return v.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
      }
    };

    const extractSLD = (norm: string): string => {
      const host = norm.split("/")[0];
      const parts = host.split(".");
      return parts.length >= 2 ? parts[parts.length - 2] : host;
    };

    // Use raw query for URL parsing — memoizedQuery strips colons (https:// → https//)
    const qNorm = normalizeForMatch(qRaw);
    const isUrlQuery = /^https?:\/\/|\./.test(qRaw);
    const qSLD = isUrlQuery && qNorm ? extractSLD(qNorm) : "";

    // Extract the first path segment and host from a URL-shaped query
    const qHost = qNorm.split("/")[0];
    const qPathFirst = qNorm.includes("/")
      ? qNorm.slice(qHost.length + 1).split("/")[0].toLowerCase()
      : "";

    type Entry = { owner_project: string; display_name: string | null; main_github: string | null; twitter: string | null; website: string | null; logo_path: string | null };

    // Returns whether the project matched, the full value of the field that hit
    // (so the UI can show "Display Name - <matching string>" and explain an
    // otherwise-opaque match), and whether that match was exact (query equals the
    // field's value, not just a substring) so we can decide whether to still offer
    // "Add manually".
    // `term` is the actual matched token to highlight inside `hint` — for URL
    // queries this is the org/handle/domain that hit, not the raw query (which
    // includes "https://github.com/…" and would never appear in the hint).
    type MatchResult = { matched: boolean; hint: string | null; exact: boolean; term?: string };
    const noMatch: MatchResult = { matched: false, hint: null, exact: false };
    const matchProject = (p: Entry): MatchResult => {
      // display_name match → hint with the display name so the suffix can show the highlighted term,
      // except on an exact match where the label alone already says everything (no redundant suffix)
      if ((p.display_name || "").toLowerCase().includes(qRaw)) {
        const isExact = normalizeString(p.display_name || "") === normalizeString(qRaw);
        return { matched: true, hint: isExact ? null : p.display_name, exact: isExact };
      }
      // owner_project key match
      if (p.owner_project.toLowerCase().includes(qRaw)) {
        return { matched: true, hint: p.owner_project, exact: p.owner_project.toLowerCase() === qRaw };
      }

      if (isUrlQuery && qNorm) {
        if (qNorm.includes("/")) {
          // GitHub / GitLab / Bitbucket: match org name against main_github
          // main_github can be a bare org name ("growthepie") or a full URL
          if (/^(github|gitlab|bitbucket)\./.test(qHost) && qPathFirst) {
            const ghVal = (p.main_github || "").toLowerCase();
            return new RegExp(`(^|/)${qPathFirst}(/|$)`).test(ghVal)
              ? { matched: true, hint: p.main_github, exact: true, term: qPathFirst }
              : noMatch;
          }

          // X / Twitter: match handle against twitter field
          // twitter is stored as a bare handle ("growthepie_eth") or occasionally a full URL
          if ((qHost === "x.com" || qHost === "twitter.com") && qPathFirst) {
            const twVal = (p.twitter || "").toLowerCase()
              .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "")
              .replace(/^@/, "")
              .replace(/\/.*$/, "");
            return twVal === qPathFirst
              ? { matched: true, hint: p.twitter, exact: true, term: qPathFirst }
              : noMatch;
          }

          // Other URL with path: prefix-match against website
          const websiteNorm = normalizeForMatch(p.website || "");
          return !!websiteNorm && websiteNorm.startsWith(qNorm)
            ? { matched: true, hint: p.website, exact: websiteNorm === qNorm, term: qNorm }
            : noMatch;
        }

        // Domain-only: SLD matching for cross-TLD / subdomain flexibility
        if (!qSLD) return noMatch;
        const websiteNorm = normalizeForMatch(p.website || "");
        const githubNorm = normalizeForMatch(p.main_github || "");
        if (!!websiteNorm && extractSLD(websiteNorm) === qSLD) return { matched: true, hint: p.website, exact: websiteNorm === qNorm, term: qSLD };
        if (!!githubNorm && extractSLD(githubNorm) === qSLD) return { matched: true, hint: p.main_github, exact: githubNorm === qNorm, term: qSLD };
        return noMatch;
      }

      // Plain text: also search website, github org, and twitter handle
      const twRaw = (p.twitter || "").toLowerCase();
      const twHandle = twRaw
        .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "")
        .replace(/^@/, "")
        .replace(/\/.*$/, "");
      if ((p.website || "").toLowerCase().includes(qRaw)) return { matched: true, hint: p.website, exact: false };
      if ((p.main_github || "").toLowerCase().includes(qRaw)) return { matched: true, hint: p.main_github, exact: false };
      if (twHandle.includes(qRaw) || twRaw.includes(qRaw)) return { matched: true, hint: p.twitter, exact: twHandle === qRaw };
      return noMatch;
    };

    // Collect matches, attaching the matching-field hint, the term to highlight,
    // and exactness to each result. `term` defaults to the raw query.
    const collectMatches = (entries: Entry[], exclude?: Set<string>) => {
      const out: (Entry & { matchHint: string | null; matchTerm: string; isExact: boolean })[] = [];
      for (const p of entries) {
        if (exclude?.has(p.owner_project.toLowerCase())) continue;
        const result = matchProject(p);
        if (result.matched) out.push({ ...p, matchHint: result.hint, matchTerm: result.term ?? qRaw, isExact: result.exact });
      }
      return out;
    };

    // Search apps dataset first, then OSS directory for projects not already found
    const appsResults = collectMatches(Object.values(ownerProjectToProjectData) as Entry[]);
    const appsKeys = new Set(appsResults.map((p) => p.owner_project.toLowerCase()));
    const ossResults = collectMatches(ossProjects, appsKeys);

    return [...appsResults, ...ossResults].slice(0, 20);
  }, [projectEditMode, memoizedQuery, query, ownerProjectToProjectData, ossProjects]);

  const singleEditMatchOwnerProject = useMemo(() => {
    if (!projectEditMode || editMatches.length !== 1) return null;
    return editMatches[0].owner_project;
  }, [editMatches, projectEditMode]);

  const closeProjectEditSearch = useCallback(() => {
    if (typeof window === "undefined") return;
    const nextParams = new URLSearchParams(window.location.search);
    nextParams.delete("search");
    nextParams.delete("query");
    nextParams.delete("search_mode");
    const nextQuery = decodeURIComponent(nextParams.toString());
    const nextUrl = nextQuery ? `${window.location.pathname}?${nextQuery}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, []);

  const projectEditSearchMode = searchParams.get("search_mode");

  return (
    <div ref={filtersRootRef} className="flex flex-col !pt-0 !pb-[0px] pl-[0px] pr-[0px] gap-y-[10px] max-h-[calc(100vh-220px)] overflow-y-auto">
      {projectEditMode && !memoizedQuery ? (
        <div className="flex flex-col pt-[14px] pb-[18px] px-[14px] gap-y-[10px]">
          <div className="flex items-center gap-x-[8px]">
            <GTPIcon icon="gtp-search" size="sm" />
            <div className="text-sm font-raleway text-color-text-primary">
              {projectEditSearchMode === "edit" ? "Search existing projects" : "Search before adding"}
            </div>
          </div>
          <div className="flex flex-col gap-y-[8px]">
            {[
              { icon: "feather:alert-triangle", color: "text-color-data-yellow", text: "Duplicate entries fragment data and break attribution — always check first." },
              { icon: "feather:search", color: "text-color-text-secondary", text: "Search by project name, website, owner_project key, or GitHub URL." },
              { icon: "feather:edit-2", color: "text-color-text-secondary", text: "Found it? Select it from results to edit the existing record instead of adding a new one." },
              { icon: "feather:plus-circle", color: "text-color-text-secondary", text: "Not found after searching? Close this and click \"Add project details\" to begin." },
            ].map(({ icon, color, text }) => (
              <div key={icon} className="flex items-start gap-x-[8px]">
                <Icon icon={icon} className={`mt-[2px] size-[12px] shrink-0 ${color}`} />
                <span className="text-xs text-color-text-primary leading-[1.5]">{text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : projectEditMode && memoizedQuery ? (
        <div className="flex flex-col pt-[10px] pb-[15px] pl-[10px] pr-[25px] gap-y-[15px]">
          {/* ── Edit section ── */}
          {editMatches.length > 0 && (
            <div className="flex flex-col md:flex-row gap-x-[10px] gap-y-[10px] items-start">
              <div className="flex gap-x-[10px] items-center shrink-0">
                <GTPIcon icon="gtp-project" size="md" className="max-sm:size-[15px]" />
                <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default max-sm:ml-[-10px]">Edit</div>
                <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />
              </div>
              <div className="flex flex-wrap gap-[5px]">
                {editMatches.map((p) => {
                  const logoSrc = p.logo_path
                    ? `https://api.growthepie.com/v1/apps/logos/${p.logo_path}`
                    : null;
                  return (
                    <div key={p.owner_project} className="flex flex-wrap items-center gap-[5px]">
                      <button
                        type="button"
                        className="flex items-center gap-x-[6px] bg-color-bg-medium hover:bg-color-ui-hover px-[10px] h-[26px] rounded-[20px] text-xs whitespace-nowrap transition-colors cursor-pointer"
                        onClick={() => {
                          closeProjectEditSearch();
                          window.dispatchEvent(new CustomEvent("projectEditSelectProject", { detail: { ownerProject: p.owner_project } }));
                          window.dispatchEvent(new CustomEvent("clearSearchOrClose"));
                        }}
                      >
                        {logoSrc ? (
                          <Image src={logoSrc} alt={p.display_name || p.owner_project} width={14} height={14} unoptimized className="rounded-[3px] object-cover" />
                        ) : (
                          <GTPIcon
                            icon="gtp-project-monochrome"
                            size="sm"
                            className="!size-[12px]"
                            containerClassName="!size-[14px] shrink-0 flex items-center justify-center"
                          />
                        )}
                        <span>
                          {p.display_name || p.owner_project}
                          {p.matchHint && !(!p.display_name && p.matchHint === p.owner_project) && (
                            <span className="text-color-text-secondary"> -&nbsp;<OpacityUnmatchedText text={p.matchHint ?? ""} query={p.matchTerm} literal /></span>
                          )}
                        </span>
                      </button>
                      {singleEditMatchOwnerProject === p.owner_project && (
                        <button
                          type="button"
                          className="flex items-center gap-x-[6px] bg-color-bg-medium hover:bg-color-ui-hover px-[12px] h-[26px] rounded-[20px] text-xs whitespace-nowrap transition-colors cursor-pointer"
                          onClick={() => {
                            closeProjectEditSearch();
                            window.dispatchEvent(new CustomEvent("projectEditSelectProjectContracts", { detail: { ownerProject: p.owner_project } }));
                            window.dispatchEvent(new CustomEvent("clearSearchOrClose"));
                          }}
                        >
                          <Icon icon="gtp:gtp-label-add-monochrome" className="size-[12px] text-color-text-secondary" />
                          Add Contracts
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* ── Add section ── */}
          {(() => {
            const { field, label } = detectProjectQueryField(memoizedQuery);
            // Use raw query value (not memoizedQuery) to avoid normalizeString stripping hyphens from URLs
            const rawValue = query || memoizedQuery;

            // Only block adding when an *exact* match exists (the project genuinely
            // already exists). Partial/fuzzy matches still let the user add manually.
            const hasExactMatch = editMatches.some((p) => p.isExact);
            if (hasExactMatch) {
              return (
                <div className="flex flex-col md:flex-row gap-x-[10px] gap-y-[6px] items-start">
                  <div className="flex gap-x-[10px] items-center shrink-0">
                    <GTPIcon icon="gtp-plus" size="md" className="max-sm:size-[15px] opacity-40" />
                    <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default max-sm:ml-[-10px] opacity-40">Add</div>
                    <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />
                  </div>
                  <div className="flex items-center gap-x-[6px] text-xs text-color-text-secondary">
                    <Icon icon="feather:alert-circle" className="size-[12px] shrink-0" />
                    <span>Project already exists — select it above to edit.</span>
                  </div>
                </div>
              );
            }

            return (
              <div className="flex flex-col md:flex-row gap-x-[10px] gap-y-[6px] items-start">
                <div className="flex gap-x-[10px] items-center shrink-0">
                  <GTPIcon icon="gtp-plus" size="md" className="max-sm:size-[15px]" />
                  <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default max-sm:ml-[-10px]">Add</div>
                  <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />
                </div>
                <div className="flex flex-wrap items-center gap-[5px]">
                  <span className="text-xs text-color-text-secondary">Add &quot;{memoizedQuery}&quot; as {label}:</span>
                  {field === "website" && (
                    <button
                      type="button"
                      className="flex items-center gap-x-[6px] bg-color-bg-medium hover:bg-color-ui-hover px-[12px] h-[26px] rounded-[20px] text-xs whitespace-nowrap transition-colors cursor-pointer"
                      onClick={() => {
                        closeProjectEditSearch();
                        window.dispatchEvent(new CustomEvent("projectEditAiProfile", { detail: { website: rawValue } }));
                        window.dispatchEvent(new CustomEvent("clearSearchOrClose"));
                      }}
                    >
                      <Icon icon="feather:cpu" className="size-[12px] text-color-text-secondary" />
                      AI Profile
                    </button>
                  )}
                  <AddManuallyButton
                    key={memoizedQuery}
                    delaySeconds={editMatches.length > 0 ? ADD_MANUALLY_DELAY_SECONDS : 0}
                    onAdd={() => {
                      closeProjectEditSearch();
                      window.dispatchEvent(new CustomEvent("projectEditAddManually", { detail: { field, value: rawValue } }));
                      window.dispatchEvent(new CustomEvent("clearSearchOrClose"));
                    }}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
      <>{memoizedQuery && allFilteredData.length > 0 && <div
        key={memoizedQuery}
        className="flex flex-col pt-[10px] pb-[15px] pl-[10px] pr-[25px] gap-y-[15px] text-[10px]">
        {allFilteredData.map(({ type, icon, filteredData, filteredGroupData, isBucketMatch }) => {
          const isShowMore = showMore[type] && type !== "Applications";
          
          // Limit chain results when stack results are present and "See more" is not expanded
          const hasStackResults = filteredGroupData && filteredGroupData.length > 0;
          const shouldLimitChains = hasStackResults && !isShowMore && type === "Chains";
          
          // Limit Applications bucket to 20 results unless showMore is true
          const resultsToRender =
            type === "Applications" && !isShowMore
              ? filteredData.slice(0, 20)
              : shouldLimitChains
                ? filteredData.slice(0, 6) // Show fewer chains when stack results are present
                : filteredData;
          
          return (
            <div 
              key={type} 
              className="flex flex-col md:flex-row gap-x-[10px] gap-y-[10px] items-start overflow-y-hidden"
            >
              <div className="flex gap-x-[10px] items-center shrink-0">
                <GTPIcon
                  icon={icon as GTPIconName}
                  size="md"
                  className="max-sm:size-[15px] max-sm:mt-[3px]"
                />
                <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default max-sm:ml-[-10px] max-sm:mt-[-3px]">
                  {isBucketMatch ? (
                    <OpacityUnmatchedText text={type} query={memoizedQuery || ""} />
                  ) : (
                    <span className="text-color-text-primary">{type}</span>
                  )}
                </div>
                <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full max-sm:mt-[-3px]" />
              </div>
              
              <div className="flex flex-col gap-[5px]">
                {/* Chain results in separate container */}
                {filteredData.length > 0 && (
                  <div className={`overflow-y-hidden ${
                    isShowMore 
                      ? "max-h-full" 
                      : "max-h-[118px] md:max-h-[87px]"
                  }`}>
                    <div className="flex flex-wrap gap-[5px] transition-[max-height] duration-300">
                      {filteredData.map((item) => {
                        const itemKey = getKey(item.label, type);
                        const isSelected = keyCoords.y !== null &&
                          keyCoords.x !== null &&
                          keyMapping[keyCoords.y]?.[keyCoords.x] === itemKey;

                        return (
                          <BucketItem
                            key={itemKey}
                            item={item}
                            itemKey={itemKey}
                            isSelected={isSelected}
                            childRefs={childRefs}
                            lastBucketIndeces={lastBucketIndeces}
                            bucket={type}
                            query={memoizedQuery}
                            showMore={showMore}
                            setShowMore={setShowMore}
                            setKeyboardExpandedStacks={setKeyboardExpandedStacks}
                            keyboardClickItemKeyRef={keyboardClickItemKeyRef}
                          />
                        )
                      })}
                    </div>
                  </div>
                )}
                
                {/* Stack results in separate container */}
                {filteredGroupData && (
                  <div ref={groupRef} className="flex flex-col gap-[5px]">
                    {filteredGroupData.map((group) => {
                      const isShowMore = showMore[`${group.label}::${type}`];
                      const isQuickBitesTopic = type === "Quick Bites";
                      const isApplicationsCategory = type === "Applications";
                      const isBlockspaceCategory = type === "Blockspace";
                      
                      // Check if this is a subcategory for Applications
                      const isApplicationsSubcategory = isApplicationsCategory && masterData?.blockspace_categories?.sub_categories && 
                        Object.values(masterData.blockspace_categories.sub_categories).includes(group.label);
                      
                      // Check if this is a subcategory for Blockspace by checking if the label exists in sub_categories
                      const isBlockspaceSubcategory = isBlockspaceCategory && masterData?.blockspace_categories?.sub_categories && 
                        Object.values(masterData.blockspace_categories.sub_categories).includes(group.label);
                      
                      return (
                        <div key={group.label} className="flex flex-col gap-[5px]">
                          <div className="text-xxs" style={{ color: 'rgb(var(--ui-hover))' }}>
                            {isQuickBitesTopic ? (
                              <>
                                <span>Quick Bites about &quot;</span>
                                <OpacityUnmatchedText
                                  text={group.label}
                                  query={memoizedQuery || ""}
                                  inheritParentColor
                                />
                                <span>&quot;:</span>
                              </>
                            ) : isApplicationsCategory ? (
                              <>
                                <span>Applications in {isApplicationsSubcategory ? "Subcategory" : "Category"}: &quot;</span>
                                <OpacityUnmatchedText
                                  text={group.label}
                                  query={memoizedQuery || ""}
                                  inheritParentColor
                                />
                                <span>&quot;:</span>
                              </>
                            ) : isBlockspaceCategory ? (
                              <>
                                <span>Explore Blockspace{isBlockspaceSubcategory ? " Subcategory" : ""}: &quot;</span>
                                <OpacityUnmatchedText
                                  text={group.label}
                                  query={memoizedQuery || ""}
                                  inheritParentColor
                                />
                                <span>&quot;:</span>
                              </>
                            ) : (
                              <>
                                <span>Chains that are part of the &quot;</span>
                                <OpacityUnmatchedText
                                  text={group.label}
                                  query={memoizedQuery || ""}
                                  inheritParentColor
                                />
                                <span>&quot;:</span>
                              </>
                            )}
                          </div>
                          {/* Stack results in separate container with height constraints */}
                          <div className={`overflow-y-hidden ${
                            isShowMore 
                              ? "max-h-full" 
                              : "max-h-[118px] md:max-h-[87px]"
                          }`}>
                            <div className="flex flex-wrap gap-[5px] transition-[max-height] duration-300">
                              {group.options.map((option) => {
                                const itemKey = getKey(option.label, `${group.label}::${type}`);
                                const isSelected = keyCoords.y !== null &&
                                  keyCoords.x !== null &&
                                  keyMapping[keyCoords.y]?.[keyCoords.x] === itemKey;

                                return (
                                  <BucketItem
                                    key={option.label}
                                    item={option}
                                    itemKey={itemKey}
                                    isSelected={isSelected}
                                    childRefs={childRefs}
                                    lastBucketIndeces={lastBucketIndeces}
                                    bucket={`${group.label}::${type}`}
                                    query={query || ""}
                                    showMore={showMore}
                                    setShowMore={setShowMore}
                                    setKeyboardExpandedStacks={setKeyboardExpandedStacks}
                                    keyboardClickItemKeyRef={keyboardClickItemKeyRef}
                                    categoryKey={isApplicationsCategory && !isApplicationsSubcategory ? (group as any).categoryKey : undefined}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>}
      {showBookmarks && <SearchBookmarks onNavigate={handleBookmarkNavigate} />}
      {showRecentSearches && (
        <div className="flex flex-col pt-[10px] pb-[15px] pl-[10px] pr-[25px] gap-y-[15px] text-[10px]">
          <div className="flex flex-col md:flex-row gap-x-[10px] gap-y-[10px] items-start overflow-y-hidden">
            <div className="flex gap-x-[10px] items-center shrink-0 md:h-[24px]">
              <div className="flex items-center justify-center w-[24px] h-[24px]">
                <Icon icon="feather:clock" className="size-[15px] text-color-text-primary" />
              </div>
              <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default">
                <span className="text-color-text-primary">Recent Searches</span>
              </div>
              <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />
            </div>

            <div className="flex flex-col gap-[8px] w-full">
              <div className="flex items-center justify-between gap-x-[10px] md:h-[24px]">
                <div className="text-xxs text-color-text-secondary">
                  Last {MAX_RECENT_SEARCHES} searches
                </div>
                <div onMouseDown={handleClearRecentSearchesMouseDown}>
                  <GTPButton
                    label="Clear"
                    size="xs"
                    className="!h-[24px]"
                    clickHandler={handleClearRecentSearches}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-[5px]">
                {recentSearches.map((recentQuery) => (
                  <SearchBadge
                    key={recentQuery}
                    className="!cursor-pointer"
                    label={recentQuery}
                    leftIcon="feather:clock"
                    rightIcon=""
                    onClick={() => handleRecentSearchClick(recentQuery)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {showRecentResults && (
        <div className={showBothRecentSections ? "w-full max-w-full box-border bg-color-ui-active px-[1px] pb-[1px] rounded-b-[27px] overflow-hidden" : ""}>
          <div className={showBothRecentSections ? "bg-color-bg-default rounded-b-[27px]" : ""}>
            <div className="flex flex-col pt-[10px] pb-[15px] pl-[10px] pr-[25px] gap-y-[15px] text-[10px]">
            <div className="flex flex-col md:flex-row gap-x-[10px] gap-y-[10px] items-start overflow-y-hidden">
              <div className="flex gap-x-[10px] items-center shrink-0 md:h-[24px]">
                <div className="flex items-center justify-center w-[24px] h-[24px]">
                  <Icon icon="feather:clock" className="size-[15px] text-color-text-primary" />
                </div>
                <div className="text-sm md:w-[120px] font-raleway leading-[150%] cursor-default">
                  <span className="text-color-text-primary">Recent Results</span>
                </div>
                <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />
              </div>

              <div className="flex flex-col gap-[8px] w-full">
                <div className="flex items-center justify-between gap-x-[10px] md:h-[24px]">
                  <div className="text-xxs text-color-text-secondary">
                    Last {MAX_RECENT_RESULTS} visited results
                  </div>
                  <div onMouseDown={handleClearRecentResultsMouseDown}>
                    <GTPButton
                      label="Clear"
                      size="xs"
                      className="!h-[24px]"
                      clickHandler={handleClearRecentResults}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-[5px]">
                  {recentResults.map((recentResult) => (
                    <Link key={`${recentResult.url}::${recentResult.label}`} href={recentResult.url}>
                      <SearchBadge
                        className="!cursor-pointer"
                        label={recentResult.label}
                        leftIcon={recentResult.icon || "feather:clock"}
                        leftIconColor={recentResult.color || "rgb(var(--text-primary))"}
                        rightIcon=""
                      />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  )
}


export const BucketItem = ({
  item,
  itemKey,
  isSelected,
  childRefs,
  lastBucketIndeces,
  bucket,
  query,
  showMore,
  setShowMore,
  setKeyboardExpandedStacks,
  keyboardClickItemKeyRef,
  onClose,
  categoryKey
}: {
  item: any,
  itemKey: string,
  isSelected: boolean,
  childRefs: any,
  lastBucketIndeces: any,
  bucket: string,
  query: string,
  showMore: { [key: string]: boolean },
  setShowMore: React.Dispatch<React.SetStateAction<{ [key: string]: boolean }>>,
  setKeyboardExpandedStacks: React.Dispatch<React.SetStateAction<Set<string>>>,
  keyboardClickItemKeyRef: React.MutableRefObject<string | null>,
  onClose?: () => void,
  categoryKey?: string
}) => {
  // Handle bucket match with trailing space
  const cleanBucket = bucket.trim();
  const isApps = cleanBucket === "Applications";
  const isQuickBites = cleanBucket === "Quick Bites";
  
  // Check if this is a bucket match (bucket name has trailing space)
  const isBucketMatch = bucket.endsWith(" ");
  
  // Check if this is a stack result (itemKey contains "::")
  const isStackResult = itemKey.includes("::");
  
  // For stack results, check if the item matches the query
  const shouldGreyOut = isStackResult && query && !normalizeString(item.label).includes(normalizeString(query));

  // Blockspace structured pills (search data) — inherit SearchBadge primary + opacity for before/after
  const labelStr = typeof item.label === "string" ? item.label : "";
  const isBlockspaceOverviewComparisonPill =
    labelStr.startsWith("Category Comparison:") || labelStr.startsWith("Chain Overview:");

  // Local ref to store the element
  const localRef = useRef<HTMLAnchorElement | null>(null);
  // Store childRefs in a ref to avoid prop modification warnings
  const childRefsRef = useRef<typeof childRefs | null>(null);

  // Sync local ref to parent ref when element changes
  useLayoutEffect(() => {
    // Update the ref wrapper to point to the latest childRefs prop
    childRefsRef.current = childRefs;
    
    const element = localRef.current;
    if (element && childRefsRef.current) {
      childRefsRef.current.current[itemKey] = element;
    } else if (childRefsRef.current) {
      delete childRefsRef.current.current[itemKey];
    }
  }, [childRefs, itemKey]);

  // For main category "See more" links, navigate to applications page with category filter
  const isMainCategorySeeMore = categoryKey && lastBucketIndeces[itemKey] && !showMore[bucket];
  
  const targetUrl = isMainCategorySeeMore
    ? `/applications?main_category=${categoryKey}`
    : lastBucketIndeces[itemKey] && !showMore[bucket] 
      ? isApps 
        ? isBucketMatch 
          ? `/applications` // No search params for Applications bucket match
          : `/applications?q=${query}&timespan=max` // Search params for normal Applications results
        : isQuickBites 
          ? `/quick-bites` 
          : ``
      : item.url;

  const persistRecentResult = () => {
    if (!isNonEmptyString(item?.label) || !isNonEmptyString(targetUrl)) return;

    saveRecentResult({
      label: item.label.trim(),
      url: targetUrl.trim(),
      icon: isNonEmptyString(item?.icon) ? item.icon : undefined,
      color: isNonEmptyString(item?.color) ? item.color : undefined,
    });
  };

  return (
    <Link
      data-selected={isSelected ? "true" : "false"}
      href={targetUrl}
      key={item.label}
      ref={localRef}

      onClick={(e) => {
        // Stop event propagation to prevent parent click handlers from firing
        e.stopPropagation();
        // console.log("Search Badge Clicked", { location: "Search", page: `${query}::${targetUrl}` });
        
        // Check if this is a keyboard-triggered click or a new tab open (Ctrl/Cmd+Click)
        const isKeyboardClick = keyboardClickItemKeyRef.current === itemKey;
        const isNewTabClick = e.ctrlKey || e.metaKey;
        const shouldPersistRecentResult = isKeyboardClick || !isNewTabClick;
        
        // Handle bucket matches: check both with and without trailing space
        const cleanBucket = bucket.trim();
        const bucketShowMore = showMore[bucket] || showMore[cleanBucket];
        
        if (lastBucketIndeces[itemKey] && !bucketShowMore) {
          // console.log("lastBucketIndeces[itemKey] && !showMore[bucket]");
          // For main category "See more" links, navigate to applications page
          if (categoryKey) {
            track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
            // Close the menu if onClose callback is provided (mobile menu)
            if (onClose) {
              onClose();
            }
            return; // Don't prevent default, let Link handle navigation
          }
          // For Quick Bites and Applications, let the Link navigate naturally
          if (isQuickBites || isApps) {
            track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
            // Close the menu if onClose callback is provided (mobile menu)
            if (onClose) {
              onClose();
            }
            return; // Don't prevent default, let Link handle navigation
          }
          // For other buckets, expand the results (set both with and without trailing space)
          setShowMore(prev => ({ 
            ...prev, 
            [bucket]: true,
            [cleanBucket]: true 
          }));
          // Track the show more event
          track("clicked Search Show More", { location: "Search", page: `${query}::${bucket}` })

          // Blur to remove focus rectangle on mouse click
          if (e.currentTarget instanceof HTMLElement) {
            e.currentTarget.blur();
          }
          e.preventDefault(); // Prevent navigation for expansion
          return;
        }
        // Track the result click for other buckets
        track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
        if (shouldPersistRecentResult) {
          persistRecentResult();
        }
      }}

      onAuxClick={(e) => {
        // Track middle mouse button click (opens in new tab)
        if (e.button === 1) {
          track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
        }
      }}

      onContextMenu={(e) => {
        // Track right-click (user may open in new tab from context menu)
        track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
      }}

      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          // Handle bucket matches: check both with and without trailing space
          const cleanBucket = bucket.trim();
          const bucketShowMore = showMore[bucket] || showMore[cleanBucket];
          
          if (lastBucketIndeces[itemKey] && !bucketShowMore) {
            // For Quick Bites and Applications, let the Link navigate naturally
            if (isQuickBites || isApps) {
              track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
              // Close the menu if onClose callback is provided (mobile menu)
              if (onClose) {
                onClose();
              }
              return; // Don't prevent default, let Link handle navigation
            }
            // For other buckets, expand the results (set both with and without trailing space)
            setShowMore(prev => ({ 
              ...prev, 
              [bucket]: true,
              [cleanBucket]: true 
            }));
            // Track the show more event
            track("clicked Search Show More", { location: "Search", page: `${query}::${bucket}` })

            setKeyboardExpandedStacks(prev => {
              const newSet = new Set(prev);
              newSet.add(itemKey);
              return newSet;
            });
            e.preventDefault(); // Prevent navigation for expansion
          } else {
            // Track keyboard selection for other buckets (Enter key on regular items)
            track("clicked Search Result", { location: "Search", page: `${query}::${targetUrl}` })
            persistRecentResult();
          }
        }
      }}
      className="relative"
    >
      {lastBucketIndeces[itemKey] && !(showMore[bucket] || showMore[bucket.trim()]) && (
        <div
          className={`
            absolute inset-[-1px] z-20 pl-[5px]
            flex items-center justify-start rounded-full whitespace-nowrap
            ${isSelected ? "underline" : "text-color-text-secondary"}
            hover:underline
            bg-color-bg-default md:bg-color-ui-active
            text-xxs
          `}
        >
          <div>See more...</div>
        </div>
      )}
      <SearchBadge
        className={`!cursor-pointer ${isSelected ? "!bg-color-ui-hover" : ""}`}
        label={
          shouldGreyOut 
            ? <span className="opacity-50">{item.label}</span> // Grey out entire text for unmatched stack results
            : (normalizeString(item.label).startsWith(normalizeString(query)) && normalizeString(item.label) !== normalizeString(query)) ||
              (normalizeString(item.label).includes(normalizeString(query)) && !normalizeString(item.label).startsWith(normalizeString(query)))
              ? (
                  <OpacityUnmatchedText
                    text={item.label}
                    query={query}
                    inheritParentColor={isBlockspaceOverviewComparisonPill}
                  />
                )
              : item.label
        }
        leftIcon={`${item.icon}` as GTPIconName}
        leftIconColor={item.color || "rgb(var(--text-primary))"}
        rightIcon=""
      />
    </Link>
  )
}

const SearchContainer = ({ children }: { children: React.ReactNode }) => {
  const { allFilteredData } = useSearchBuckets();
  const searchParams = useSearchParams();
  const query = searchParams.get("query");
  const projectEditMode = useUIContext((state) => state.projectEditMode);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [isScreenTall, setIsScreenTall] = useState(false);
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  // Calculate total number of results
  const totalResults = allFilteredData.reduce((total, { filteredData }) => total + filteredData.length, 0);

  const showKeyboardShortcuts = query &&
    allFilteredData.length > 0 &&
    isScreenTall &&
    totalResults >= 10;

  // Add a ref to check for overflow
  const contentRef = useRef<HTMLDivElement>(null);

  // Check for overflow when content changes
  useEffect(() => {
    if (contentRef.current) {
      const hasVerticalOverflow = contentRef.current.scrollHeight > contentRef.current.clientHeight;
      setHasOverflow(hasVerticalOverflow);
    }
  }, [allFilteredData, query]);

  // Add effect to check screen height
  useEffect(() => {
    const checkScreenHeight = () => {
      setIsScreenTall(window.innerHeight >= 500);
    };

    // Initial check
    checkScreenHeight();

    // Add listener for resize events
    window.addEventListener('resize', checkScreenHeight);

    // Cleanup
    return () => window.removeEventListener('resize', checkScreenHeight);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(event.key)) {
        setPressedKey(event.key);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(event.key)) {
        // Add a delay before resetting the pressed key
        setTimeout(() => {
          setPressedKey(null);
        }, 200); // 200ms delay
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  return (
    <div className={`fixed ${projectEditMode ? "top-[90px] md:top-[90px]" : "top-[80px] md:top-[33px]"} left-[50%] translate-x-[-50%] z-[111] w-[calc(100vw-20px)] md:w-[660px] max-h-[calc(100vh-100px)] p-2.5 bg-color-bg-medium rounded-[32px] shadow-[0px_0px_50px_0px_rgba(0,0,0,1.00)] flex flex-col justify-start items-center`}>
      {/* Add a wrapper div that will handle the overflow */}
      <div ref={contentRef} className="w-full flex-1 overflow-hidden flex flex-col min-h-0">
        <div className={`w-full bg-color-ui-active rounded-t-[22px] ${hasOverflow ? 'rounded-bl-[22px]' : 'rounded-b-[22px]'} flex flex-col justify-start items-center gap-2.5 flex-shrink-0`}>
          {children}
        </div>
      </div>
      {/* Keyboard shortcuts will now stay at the bottom */}
      <div className={`flex px-[10px] pt-2 pb-[5px] items-start gap-[15px] self-stretch flex-shrink-0 ${!showKeyboardShortcuts ? 'hidden' : ''} max-sm:hidden`}>
        <div className="flex h-[21px] py-[2px] px-0 items-center gap-[5px]">
          <svg xmlns="http://www.w3.org/2000/svg" width="70" height="21" viewBox="0 0 70 21" fill="none">
            {/* Up arrow */}
            <rect 
              x="24" 
              width="22" 
              height="10" 
              rx="2" 
              // fill={pressedKey === 'ArrowUp' ? "#5A6462" : "#151A19"}
              className={`${pressedKey === 'ArrowUp' ? "fill-color-ui-hover" : "fill-color-ui-active"}`}
            />
            <path 
              d="M32.6708 6.77639L34.5528 3.01246C34.737 2.64394 35.263 2.64394 35.4472 3.01246L37.3292 6.77639C37.4954 7.10884 37.2537 7.5 36.882 7.5H33.118C32.7463 7.5 32.5046 7.10884 32.6708 6.77639Z" 
              className="text-color-text-primary stroke-color-text-primary"
              // fill="#CDD8D3" 
              // stroke="#CDD8D3"
            />
            
            {/* Left arrow */}
            <rect 
              y="11" 
              width="22" 
              height="10" 
              rx="2" 
              fill={pressedKey === 'ArrowLeft' ? "#5A6462" : "#151A19"}
            />
            <path 
              d="M12.8336 18.0581L8.33821 16.4715C7.89343 16.3145 7.89343 15.6855 8.33822 15.5285L12.8336 13.9419C13.1589 13.8271 13.5 14.0684 13.5 14.4134L13.5 17.5866C13.5 17.9316 13.1589 18.1729 12.8336 18.0581Z" 
              className="text-color-text-primary stroke-color-text-primary"
              // fill="#CDD8D3" 
              // stroke="#CDD8D3"
            />
            
            {/* Right arrow */}
            <rect 
              x="48" 
              y="11" 
              width="22" 
              height="10" 
              rx="2" 
              fill={pressedKey === 'ArrowRight' ? "#5A6462" : "#151A19"}
            />
            <path 
              d="M57.1664 13.9419L61.6618 15.5285C62.1066 15.6855 62.1066 16.3145 61.6618 16.4715L57.1664 18.0581C56.8411 18.1729 56.5 17.9316 56.5 17.5866L56.5 14.4134C56.5 14.0684 56.8411 13.8271 57.1664 13.9419Z" 
              className="text-color-text-primary stroke-color-text-primary"
              // fill="#CDD8D3" 
              // stroke="#CDD8D3"
            />
            
            {/* Down arrow */}
            <rect 
              x="24" 
              y="11" 
              width="22" 
              height="10" 
              rx="2" 
              fill={pressedKey === 'ArrowDown' ? "#5A6462" : "#151A19"}
            />
            <path 
              d="M37.3292 14.2236L35.4472 17.9875C35.263 18.3561 34.737 18.3561 34.5528 17.9875L32.6708 14.2236C32.5046 13.8912 32.7463 13.5 33.118 13.5L36.882 13.5C37.2537 13.5 37.4954 13.8912 37.3292 14.2236Z" 
              className="text-color-text-primary stroke-color-text-primary"
              // fill="#CDD8D3" 
              // stroke="#CDD8D3"
            />
          </svg>
          <div className="text-color-text-primary font-raleway text-xs leading-[150%] font-feature-lining font-feature-proportional cursor-default">Move</div>
        </div>
        <div className="flex h-[21px] py-[2px] px-0 items-center gap-[5px] flex-[1_0_0]">
          <svg xmlns="http://www.w3.org/2000/svg" width="22" height="21" viewBox="0 0 22 21" fill="none">
            <rect 
              y="0.5" 
              width="22" 
              height="20" 
              rx="2" 
              // fill={pressedKey === 'Enter' ? "#5A6462" : "#151A19"} 
              className={`${pressedKey === 'Enter' ? "fill-color-ui-hover" : "fill-color-ui-active"}`}
            />
            <path d="M16 5.5V12.5C16 13.0523 15.5523 13.5 15 13.5H9" className="text-color-text-primary stroke-color-text-primary" strokeWidth="2" />
            <path d="M10.3336 15.5581L5.83821 13.9715C5.39343 13.8145 5.39343 13.1855 5.83822 13.0285L10.3336 11.4419C10.6589 11.3271 11 11.5684 11 11.9134L11 15.0866C11 15.4316 10.6589 15.6729 10.3336 15.5581Z" className="text-color-text-primary stroke-color-text-primary" />
          </svg>
          <div className="text-color-text-primary font-raleway text-xs leading-[150%] font-feature-lining font-feature-proportional cursor-default">Select</div>
        </div>
        <div className="w-[7px] h-[8px]"></div>
        <div className="flex h-[21px] py-[2px] px-0 items-center gap-[5px]">
          <div className={`w-[22px] h-[20px] shrink-0 rounded-[2px] flex items-center justify-center ${pressedKey === 'Escape' ? "bg-color-ui-hover" : "bg-color-ui-active"}`}>
            <div className={`w-[22px] h-[20px] shrink-0 rounded-[2px] flex items-center justify-center mt-[1px] text-color-text-primary numbers-xxxs cursor-default ${pressedKey === 'Escape' ? "bg-color-ui-hover" : "bg-color-ui-active"}`}>
              ESC
            </div>
          </div>
          <div className="text-color-text-primary font-raleway text-xs leading-[150%] font-feature-lining font-feature-proportional cursor-default">Close</div>
        </div>
      </div>
    </div>
  )
}
