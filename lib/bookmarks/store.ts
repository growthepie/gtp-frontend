"use client";

import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { GTPIconName } from "@/icons/gtp-icon-names";
import { useUIStore } from "@/contexts/UIContext";

/**
 * Bookmarks live only in the user's browser (localStorage). Nothing about which
 * pages a given user bookmarked is sent to or stored on our servers.
 */
export type Bookmark = {
  id: string;
  /** Exact URL (pathname + search + hash) at the time of bookmarking. */
  url: string;
  /** Pathname only; used to decide whether the current page is bookmarked. */
  path: string;
  title: string;
  icon?: GTPIconName;
  /** Main menu group (e.g. "Fundamentals"); used to fold bookmarks into folders on overflow. */
  group: string;
  groupIcon?: GTPIconName;
  createdAt: number;
};

type BookmarksState = {
  bookmarks: Bookmark[];
  add: (bookmark: Omit<Bookmark, "id" | "createdAt">) => void;
  removeByPath: (path: string) => void;
  remove: (id: string) => void;
  setBookmarks: (bookmarks: Bookmark[]) => void;
};

export const BOOKMARKS_STORAGE_KEY = "gtp-bookmarks";
const MAX_BOOKMARKS = 50;

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const useBookmarksStore = create<BookmarksState>()(
  persist(
    (set) => ({
      bookmarks: [],
      add: (bookmark) =>
        set((state) => {
          if (state.bookmarks.some((b) => b.path === bookmark.path)) return state;
          const next = [...state.bookmarks, { ...bookmark, id: makeId(), createdAt: Date.now() }];
          return { bookmarks: next.slice(-MAX_BOOKMARKS) };
        }),
      removeByPath: (path) =>
        set((state) => ({ bookmarks: state.bookmarks.filter((b) => b.path !== path) })),
      remove: (id) => set((state) => ({ bookmarks: state.bookmarks.filter((b) => b.id !== id) })),
      setBookmarks: (bookmarks) => set({ bookmarks }),
    }),
    {
      name: BOOKMARKS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Rehydrated manually after mount (see useBookmarksHydrated) to avoid SSR hydration mismatches.
      skipHydration: true,
    },
  ),
);

let hydrationStarted = false;

const subscribeHydration = (cb: () => void) => useBookmarksStore.persist.onFinishHydration(cb);
const getHydrated = () => useBookmarksStore.persist.hasHydrated();
const getServerHydrated = () => false;

/** Loads bookmarks from localStorage after mount and keeps open tabs in sync. Returns true once loaded. */
export function useBookmarksHydrated() {
  useEffect(() => {
    if (hydrationStarted) return;
    hydrationStarted = true;
    useBookmarksStore.persist.rehydrate();
    window.addEventListener("storage", (e) => {
      if (e.key === BOOKMARKS_STORAGE_KEY) useBookmarksStore.persist.rehydrate();
    });
  }, []);

  return useSyncExternalStore(subscribeHydration, getHydrated, getServerHydrated);
}

/** True when bookmark UI should render: bookmarks are loaded and switched on with the "|" shortcut. */
export function useBookmarksVisible() {
  const hydrated = useBookmarksHydrated();
  const showBookmarks = useUIStore((state) => state.showBookmarks);
  return hydrated && showBookmarks;
}
