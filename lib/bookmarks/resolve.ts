import { navigationItems, contributorsItem, NavigationItem } from "@/lib/navigation";
import { GTPIconName } from "@/icons/gtp-icon-names";

export type BookmarkGroupInfo = {
  group: string;
  groupIcon?: GTPIconName;
};

const OTHER_GROUP: BookmarkGroupInfo = { group: "Other", groupIcon: "gtp-overview" };

const stripQuery = (url: string) => url.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
const firstSegment = (path: string) => path.split("/").filter(Boolean)[0] ?? "";

const itemUrls = (item: NavigationItem) => {
  const urls = item.options.map((o) => o.url).filter((u): u is string => !!u && u.startsWith("/"));
  if (item.href?.startsWith("/")) urls.push(item.href);
  return urls.map(stripQuery);
};

/** Finds the main menu group (e.g. "Fundamentals") a pathname belongs to. */
export function getBookmarkGroup(pathname: string): BookmarkGroupInfo {
  const path = stripQuery(pathname);
  const items = [...navigationItems, contributorsItem];

  // 1. Exact match on a menu entry
  for (const item of items) {
    if (itemUrls(item).includes(path)) return { group: item.label, groupIcon: item.icon };
  }

  // 2. Longest prefix match (e.g. /quick-bites/some-slug under /quick-bites)
  let best: { item: NavigationItem; len: number } | null = null;
  for (const item of items) {
    for (const url of itemUrls(item)) {
      if (url !== "/" && path.startsWith(`${url}/`) && (!best || url.length > best.len)) {
        best = { item, len: url.length };
      }
    }
  }
  if (best) return { group: best.item.label, groupIcon: best.item.icon };

  // 3. Same top-level route segment (e.g. /fundamentals/* or /chains/*)
  const segment = firstSegment(path);
  if (segment) {
    for (const item of items) {
      if (itemUrls(item).some((url) => firstSegment(url) === segment)) {
        return { group: item.label, groupIcon: item.icon };
      }
    }
  }

  return OTHER_GROUP;
}
