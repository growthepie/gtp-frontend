"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { GTPIcon } from "@/components/layout/GTPIcon";
import { useUIStore } from "@/contexts/UIContext";
import { Bookmark, useBookmarksVisible, useBookmarksStore } from "@/lib/bookmarks/store";
import { trackAnonymous } from "@/lib/tracking";

type Group = { name: string; icon?: Bookmark["groupIcon"]; items: Bookmark[] };

const groupBookmarks = (bookmarks: Bookmark[]): Group[] => {
  const groups = new Map<string, Group>();
  bookmarks.forEach((b) => {
    if (!groups.has(b.group)) groups.set(b.group, { name: b.group, icon: b.groupIcon, items: [] });
    groups.get(b.group)!.items.push(b);
  });
  return Array.from(groups.values());
};


/**
 * Drag-to-reorder using native HTML drag and drop (works across wrapped rows).
 * The list reorders live while dragging; hovering the first/second half of an item
 * (left/right for "x", top/bottom for "y") places the dragged item before/after it.
 */
function useDragReorder<T>(
  items: T[],
  getKey: (item: T) => string,
  onReorder: (items: T[]) => void,
  axis: "x" | "y" = "x",
) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const draggingRef = useRef(false);

  const itemProps = (item: T) => {
    const key = getKey(item);
    return {
      draggable: true,
      "data-dragging": dragKey === key || undefined,
      onDragStart: (e: React.DragEvent) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", key);
        draggingRef.current = true;
        setDragKey(key);
      },
      onDragOver: (e: React.DragEvent) => {
        if (dragKey === null) return; // drag belongs to another list
        e.preventDefault();
        e.stopPropagation();
        if (dragKey === key) return;
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const after =
          axis === "x" ? e.clientX > rect.left + rect.width / 2 : e.clientY > rect.top + rect.height / 2;
        const from = items.findIndex((i) => getKey(i) === dragKey);
        if (from === -1) return;
        const next = items.filter((i) => getKey(i) !== dragKey);
        const overIndex = next.findIndex((i) => getKey(i) === key);
        next.splice(after ? overIndex + 1 : overIndex, 0, items[from]);
        if (next.some((i, idx) => i !== items[idx])) onReorder(next);
      },
      onDrop: (e: React.DragEvent) => {
        if (dragKey !== null) e.preventDefault();
      },
      onDragEnd: () => {
        setDragKey(null);
        // Swallow a click that can follow a drag before re-enabling navigation
        setTimeout(() => (draggingRef.current = false), 0);
      },
    };
  };

  return { itemProps, draggingRef };
}

// Filled, matching the active bookmark button next to page titles (feather sets fill="none" on inner elements)
const bookmarkIcon = (
  <Icon icon="feather:bookmark" className="size-[15px] text-color-text-primary [&_*]:[fill:currentColor]" />
);

/**
 * Horizontal space in the search panel that isn't available to the chips on the single row:
 * panel padding (5 + 5) + section padding (10 left + 25 right) + label column (24 icon + 10 gap
 * + 120 label + 10 gap + 6 dot) + 10 gap before the chips + 4 slack for a scrollbar/rounding.
 * Keep in sync with sectionClasses / rowClasses / RowLabel and the SearchContainer in GlobalSearchBar.
 */
const PANEL_CHROME_PX = 10 + 35 + 170 + 10 + 4;

/**
 * "bar" variant (full width of the top bar): width of the label column, leaving roughly 15px
 * between the label and the first chip. Group rows fit the longest group name ("Data Availability").
 */
const BAR_LABEL_PX = { open: 142, openGroup: 158, collapsed: 55 };
const BAR_PADDING_RIGHT_PX = 15;

type Variant = "panel" | "bar";

// A single row is 24px tall, so the bar fits in the space that is already free between the top bar
// and the first side nav item (see the top padding in components/sidebar/Sidebar).
const barSectionClasses = "flex flex-col py-[2px] pr-[15px] gap-y-[4px] text-[10px]";
const sectionClasses = "flex flex-col pt-[10px] pb-[15px] pl-[10px] pr-[25px] gap-y-[15px] text-[10px]";
const rowClasses = "flex flex-col md:flex-row gap-x-[10px] gap-y-[10px] items-start";

/**
 * Whether the "bar" variant's label column shows its text: it follows the side nav while lined up
 * with it, and always does while the bar sits beside the side nav (">").
 */
function useIsBarLabelWide() {
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const isBesideNav = useUIStore((s) => s.bookmarksBarBesideNav);
  return isSidebarOpen || isBesideNav;
}

type BarLabelProps = { icon: React.ReactNode; label: string; isMain?: boolean };

/**
 * Label column of the "bar" variant, lined up with the side nav's icons and labels.
 * `isMain` matches the text size of the side nav's sub items; group names are one size smaller.
 */
function BarLabel({ icon, label, isMain = false }: BarLabelProps) {
  const isWide = useIsBarLabelWide();
  return (
    <div
      className="flex shrink-0 items-center gap-x-[12px] h-[20px] pl-[16px] overflow-hidden transition-[width] duration-sidebar ease-sidebar"
      style={{ width: BAR_LABEL_PX[!isWide ? "collapsed" : isMain ? "open" : "openGroup"] }}
      title={label}
    >
      <div className="flex shrink-0 items-center justify-center w-[24px] h-[20px]">{icon}</div>
      <span
        className={`${isMain ? "heading-large-xs" : "heading-large-xxs"} whitespace-nowrap text-color-text-primary transition-opacity duration-sidebar ${isWide ? "opacity-100" : "opacity-0"}`}
      >
        {label}
      </span>
    </div>
  );
}

/** Label column matching the search result buckets: icon, name (120px), dot. */
function RowLabel({ icon, label, showDot = true }: { icon: React.ReactNode; label: string; showDot?: boolean }) {
  return (
    <div className="flex gap-x-[10px] items-center shrink-0 md:h-[24px]">
      <div className="flex items-center justify-center w-[24px] h-[24px]">{icon}</div>
      <div className="text-sm md:w-[120px] font-raleway leading-[150%] truncate">
        <span className="text-color-text-primary">{label}</span>
      </div>
      {showDot && <div className="w-[6px] h-[6px] bg-color-bg-medium rounded-full" />}
    </div>
  );
}

/**
 * Bookmarks for the search panel (shown on hover, before search is in use). Bookmarks
 * come from the user's browser only (see lib/bookmarks/store). If they fit on one row
 * they show as a single "Bookmarks" row; otherwise they are split into one row per main
 * menu group, like search result buckets. Chips and groups can be dragged to reorder.
 *
 * variant "panel" sits inside the search panel; "bar" spans the whole top bar, with the
 * labels in the side nav column.
 */
export default function SearchBookmarks({
  onNavigate,
  variant = "panel",
}: {
  onNavigate?: () => void;
  variant?: Variant;
}) {
  const isBar = variant === "bar";
  const isBarLabelWide = useIsBarLabelWide();
  const visible = useBookmarksVisible();
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  const setBookmarks = useBookmarksStore((s) => s.setBookmarks);
  const remove = useBookmarksStore((s) => s.remove);

  const rootRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [isGrouped, setIsGrouped] = useState(false);

  const groups = useMemo(() => groupBookmarks(bookmarks), [bookmarks]);

  // Decide single row vs. grouped rows *before* the panel is shown, to avoid flashing from
  // one layout to the other. This section stays mounted while the search panel is hidden
  // (display: none), so nothing in it can be measured then. Instead:
  // - the flat list is measured from a hidden copy portaled into <body> (always laid out), and
  // - the room for it is derived from the search panel, which is always visible as the search
  //   bar. Its width already reflects whether the side nav is expanded or collapsed, and a
  //   ResizeObserver keeps it current through the sidebar transition and window resizes.
  // The "bar" variant is only mounted while visible, so its own width can be used directly.
  useLayoutEffect(() => {
    const panel = isBar ? rootRef.current : rootRef.current?.closest("[data-search-panel]");
    const measure = measureRef.current;
    if (!panel || !measure) return;
    const chrome = isBar
      ? (isBarLabelWide ? BAR_LABEL_PX.open : BAR_LABEL_PX.collapsed) + BAR_PADDING_RIGHT_PX
      : PANEL_CHROME_PX;
    const check = () => {
      const available = panel.getBoundingClientRect().width - chrome;
      setIsGrouped(measure.scrollWidth > available);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(panel);
    ro.observe(measure);
    return () => ro.disconnect();
  }, [bookmarks, visible, isBar, isBarLabelWide]);

  const flat = useDragReorder(bookmarks, (b) => b.id, setBookmarks);
  const groupDrag = useDragReorder(
    groups,
    (g) => g.name,
    (next) => setBookmarks(next.flatMap((g) => g.items)),
    "y",
  );
  const reorderWithinGroup = (name: string, items: Bookmark[]) =>
    setBookmarks(groups.flatMap((g) => (g.name === name ? items : g.items)));

  const onOpen = useCallback(
    (bookmark: Bookmark) => {
      trackAnonymous("clicked Bookmark", { page: bookmark.path, group: bookmark.group });
      onNavigate?.();
    },
    [onNavigate],
  );

  const onRemove = useCallback(
    (bookmark: Bookmark) => {
      remove(bookmark.id);
      trackAnonymous("bookmark removed", { page: bookmark.path, group: bookmark.group });
    },
    [remove],
  );

  if (!visible) return null;
  if (bookmarks.length === 0) {
    if (!isBar) return null;
    return (
      <div className={barSectionClasses}>
        <div className="flex items-center">
          <BarLabel icon={bookmarkIcon} label="Bookmarks" isMain />
          <span className="text-xs text-color-text-secondary">
            Use the bookmark icon next to a page title to add it here.
          </span>
        </div>
      </div>
    );
  }

  const rowClass = isBar ? "flex items-start" : rowClasses;

  return (
    // data-search-bookmarks: focus in here doesn't switch the search panel into "search in use"
    // mode (see Filters in components/search/Components.tsx)
    <div ref={rootRef} className="relative" data-search-bookmarks>
      {/* Hidden copy of the flat list on one line, kept outside the (possibly hidden) panel */}
      {createPortal(
        <div
          ref={measureRef}
          aria-hidden
          className="fixed top-0 left-[-10000px] invisible pointer-events-none flex gap-[5px] w-max"
        >
          {bookmarks.map((b) => (
            <ChipBody key={b.id} bookmark={b} />
          ))}
        </div>,
        document.body,
      )}

      <div className={isBar ? barSectionClasses : sectionClasses}>
        {!isGrouped ? (
          <div className={rowClass}>
            {isBar ? (
              <BarLabel icon={bookmarkIcon} label="Bookmarks" isMain />
            ) : (
              <RowLabel icon={bookmarkIcon} label="Bookmarks" />
            )}
            <div className="flex flex-wrap gap-[5px] flex-1 min-w-0" role="toolbar" aria-label="Bookmarks">
              {bookmarks.map((b) => (
                <div key={b.id} {...flat.itemProps(b)} className={dragItemClasses}>
                  <BookmarkChip compact={isBar} bookmark={b} draggingRef={flat.draggingRef} onOpen={onOpen} onRemove={onRemove} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Section heading when split into group rows */}
            {isBar ? (
              <BarLabel icon={bookmarkIcon} label="Bookmarks" isMain />
            ) : (
              <RowLabel icon={bookmarkIcon} label="Bookmarks" showDot={false} />
            )}
            {groups.map((g) => (
              <div key={g.name} {...groupDrag.itemProps(g)} className={`${rowClass} ${dragItemClasses}`}>
                <div className="cursor-grab active:cursor-grabbing" title="Drag to reorder groups">
                  {isBar ? (
                    <BarLabel icon={g.icon ? <GTPIcon icon={g.icon} size="sm" /> : null} label={g.name} />
                  ) : (
                    <RowLabel icon={g.icon ? <GTPIcon icon={g.icon} size="md" /> : null} label={g.name} />
                  )}
                </div>
                <GroupChips
                  compact={isBar}
                  group={g}
                  onReorder={(items) => reorderWithinGroup(g.name, items)}
                  onOpen={onOpen}
                  onRemove={onRemove}
                />
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function GroupChips({
  compact,
  group,
  onReorder,
  onOpen,
  onRemove,
}: {
  compact?: boolean;
  group: Group;
  onReorder: (items: Bookmark[]) => void;
  onOpen: ChipProps["onOpen"];
  onRemove: ChipProps["onRemove"];
}) {
  const { itemProps, draggingRef } = useDragReorder(group.items, (b) => b.id, onReorder);
  return (
    <div className="flex flex-wrap gap-[5px] flex-1 min-w-0" role="group" aria-label={`${group.name} bookmarks`}>
      {group.items.map((b) => (
        <div key={b.id} {...itemProps(b)} className={dragItemClasses}>
          <BookmarkChip compact={compact} bookmark={b} draggingRef={draggingRef} onOpen={onOpen} onRemove={onRemove} />
        </div>
      ))}
    </div>
  );
}

const chipClasses =
  "group/bookmark relative flex items-center gap-x-[6px] h-[24px] pl-[6px] pr-[10px] rounded-full bg-color-bg-medium hover:bg-color-ui-hover text-xs whitespace-nowrap select-none cursor-pointer transition-colors";

const dragItemClasses = "data-[dragging]:opacity-40 transition-opacity";

function ChipBody({ bookmark }: { bookmark: Bookmark }) {
  return (
    <div className={chipClasses}>
      {bookmark.icon && <GTPIcon icon={bookmark.icon} size="sm" />}
      <span className="max-w-[180px] truncate">{bookmark.title}</span>
    </div>
  );
}

type ChipProps = {
  /** Shorter chip for the full-width bar */
  compact?: boolean;
  bookmark: Bookmark;
  draggingRef: React.RefObject<boolean>;
  onOpen: (bookmark: Bookmark) => void;
  onRemove: (bookmark: Bookmark) => void;
};

function BookmarkChip({ compact = false, bookmark, draggingRef, onOpen, onRemove }: ChipProps) {
  return (
    <div className={`${chipClasses} ${compact ? "!h-[20px]" : ""}`}>
      <Link
        href={bookmark.url}
        draggable={false}
        onClick={(e) => {
          if (draggingRef.current) {
            e.preventDefault();
            return;
          }
          onOpen(bookmark);
        }}
        className="flex flex-1 min-w-0 items-center gap-x-[6px]"
        title={bookmark.title}
      >
        {bookmark.icon && <GTPIcon icon={bookmark.icon} size="sm" />}
        <span className="max-w-[180px] truncate">{bookmark.title}</span>
      </Link>
      <button
        type="button"
        aria-label={`Remove "${bookmark.title}" from bookmarks`}
        onClick={() => onRemove(bookmark)}
        className="absolute right-[2px] flex items-center justify-center size-[16px] rounded-full bg-color-bg-default opacity-0 group-hover/bookmark:opacity-100 focus-visible:opacity-100 transition-opacity"
      >
        <Icon icon="feather:x" className="size-[10px]" />
      </button>
    </div>
  );
}
