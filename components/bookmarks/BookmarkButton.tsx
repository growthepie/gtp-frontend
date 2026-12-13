"use client";

import { usePathname } from "next/navigation";
import { Icon } from "@iconify/react";
import { GTPIconName } from "@/icons/gtp-icon-names";
import { GTP_BUTTON_INTERACTION_CLASSES } from "@/components/GTPComponents/ButtonComponents/GTPButton";
import { useBookmarksHydrated, useBookmarksStore } from "@/lib/bookmarks/store";
import { getBookmarkGroup } from "@/lib/bookmarks/resolve";
import { trackAnonymous } from "@/lib/tracking";

type Props = {
  title: string;
  icon?: GTPIconName;
  className?: string;
};

/** Desktop-only toggle shown next to a page title. Bookmarks are stored in the user's browser only. */
export default function BookmarkButton({ title, icon, className = "" }: Props) {
  const pathname = usePathname();
  const hydrated = useBookmarksHydrated();
  const isBookmarked = useBookmarksStore((s) => s.bookmarks.some((b) => b.path === pathname));
  const add = useBookmarksStore((s) => s.add);
  const removeByPath = useBookmarksStore((s) => s.removeByPath);

  if (!pathname || pathname === "/" || !hydrated) return null;

  const handleClick = () => {
    const { group, groupIcon } = getBookmarkGroup(pathname);
    if (isBookmarked) {
      removeByPath(pathname);
      trackAnonymous("bookmark removed", { page: pathname, group });
      return;
    }
    const { pathname: path, search, hash } = window.location;
    add({ url: `${path}${search}${hash}`, path: pathname, title, icon, group, groupIcon });
    trackAnonymous("bookmark added", { page: pathname, group });
  };

  const label = isBookmarked ? `Remove "${title}" from bookmarks` : `Bookmark "${title}"`;

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      aria-pressed={isBookmarked}
      title={isBookmarked ? "Remove bookmark" : "Bookmark this page"}
      className={`hidden md:flex shrink-0 items-center justify-center size-[28px] rounded-full text-color-text-secondary hover:text-color-text-primary ${GTP_BUTTON_INTERACTION_CLASSES} ${isBookmarked ? "!text-color-text-primary" : ""} ${className}`}
    >
      <Icon
        icon="feather:bookmark"
        // feather icons set fill="none" on inner elements, so fill those for the active state
        className={`size-[16px] ${isBookmarked ? "[&_*]:[fill:currentColor]" : ""}`}
      />
    </button>
  );
}
