"use client";
import { Icon } from "@iconify/react";
import { GTPIcon } from "@/components/layout/GTPIcon";
import { GTPIconName } from "@/icons/gtp-icon-names";
import { Bookmark, useBookmarksHydrated, useBookmarksStore } from "@/lib/bookmarks/store";
import { trackAnonymous } from "@/lib/tracking";
import { SidebarLink } from "@/lib/transform-navigation";
import SidebarSubItem from "./SidebarSubItem";

export type SidebarView = "menu" | "bookmarks";

/**
 * Switch at the top of the side nav between the menu and the user's bookmarks ("<" shows it).
 * Collapsed, it is a single button that switches to the other view.
 */
export function SidebarViewToggle({
  view,
  onChange,
  isOpen,
}: {
  view: SidebarView;
  onChange: (view: SidebarView) => void;
  isOpen: boolean;
}) {
  const options: { view: SidebarView; label: string; icon: React.ReactNode }[] = [
    { view: "menu", label: "Menu", icon: <GTPIcon icon={"gtp-menu" as GTPIconName} size="sm" /> },
    { view: "bookmarks", label: "Bookmarks", icon: <Icon icon="feather:bookmark" className="size-[15px]" /> },
  ];

  if (!isOpen) {
    const next = options.find((option) => option.view !== view)!;
    return (
      <div className="md:pl-[5px] pb-[10px]">
        <button
          type="button"
          onClick={() => onChange(next.view)}
          title={`Show ${next.label.toLowerCase()}`}
          aria-label={`Show ${next.label.toLowerCase()}`}
          className="flex items-center justify-center size-[38px] rounded-full bg-color-bg-medium hover:bg-color-ui-hover"
        >
          {next.icon}
        </button>
      </div>
    );
  }

  return (
    <div className="md:pl-[5px] pr-[10px] pb-[10px]">
      <div role="tablist" aria-label="Side nav view" className="flex h-[36px] p-[3px] rounded-full bg-color-bg-medium">
        {options.map((option) => {
          const isSelected = option.view === view;
          return (
            <button
              key={option.view}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onChange(option.view)}
              className={`flex flex-1 items-center justify-center gap-x-[8px] rounded-full heading-small-xs whitespace-nowrap transition-colors ${isSelected ? "bg-color-ui-active text-color-text-primary" : "text-color-text-secondary hover:bg-color-ui-hover hover:text-color-text-primary"}`}
            >
              {option.icon}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Splits bookmarks into their main menu groups, in the order the user arranged them. */
const groupBookmarks = (bookmarks: Bookmark[]) => {
  const groups = new Map<string, Bookmark[]>();
  bookmarks.forEach((bookmark) => {
    if (!groups.has(bookmark.group)) groups.set(bookmark.group, []);
    groups.get(bookmark.group)!.push(bookmark);
  });
  return Array.from(groups, ([name, items]) => ({ name, items }));
};

/** The user's bookmarks as a vertical list in the side nav, under their main menu group's name. */
export function SidebarBookmarksList({ isOpen, onClose }: { isOpen: boolean; onClose?: () => void }) {
  const hydrated = useBookmarksHydrated();
  const bookmarks = useBookmarksStore((s) => s.bookmarks);
  if (!hydrated) return null;

  if (bookmarks.length === 0) {
    return isOpen ? (
      <p className="md:pl-[19px] pr-[15px] text-xs text-color-text-secondary">
        No bookmarks yet. Use the bookmark icon next to a page title to add one.
      </p>
    ) : null;
  }

  return (
    <div className="flex flex-col">
      {groupBookmarks(bookmarks).map((group) => (
        <div key={group.name} className="flex flex-col">
          <div className="p-[5px] md:pl-[19px] whitespace-nowrap heading-caps-xs text-color-text-secondary">
            {isOpen ? group.name.toUpperCase() : <span>&nbsp;</span>}
          </div>
          {group.items.map((bookmark) => {
            const item: SidebarLink = {
              level: 1,
              type: "link",
              label: bookmark.title,
              icon: bookmark.icon ?? bookmark.groupIcon ?? "gtp-overview",
              href: bookmark.url,
            };
            return (
              <SidebarSubItem
                key={bookmark.id}
                item={item}
                isOpen={isOpen}
                isParentExpanded
                onClose={onClose}
                // Which pages someone bookmarked is only tracked anonymously
                onTrackClick={() =>
                  trackAnonymous("clicked Bookmark", { page: bookmark.path, group: bookmark.group })
                }
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
