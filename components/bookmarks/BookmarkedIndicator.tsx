"use client";

import { Icon } from "@iconify/react";
import { useBookmarksVisible, useBookmarksStore } from "@/lib/bookmarks/store";

/** Small filled bookmark icon shown next to a link whose page the user has bookmarked. */
export default function BookmarkedIndicator({ href, className = "" }: { href?: string; className?: string }) {
  const visible = useBookmarksVisible();
  const isBookmarked = useBookmarksStore((s) => !!href && s.bookmarks.some((b) => b.path === href));

  if (!visible || !isBookmarked) return null;

  return (
    <Icon
      icon="feather:bookmark"
      aria-label="Bookmarked"
      role="img"
      // feather icons set fill="none" on inner elements, so fill those
      className={`shrink-0 size-[12px] text-color-text-secondary [&_*]:[fill:currentColor] ${className}`}
    />
  );
}
