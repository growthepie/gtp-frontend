import {
  SidebarChainLink,
  SidebarLink,
  SidebarMenuGroup,
  SidebarNavigationItem,
  SidebarSectionTitle,
} from "@/lib/transform-navigation";

type GroupChild = SidebarLink | SidebarChainLink | SidebarSectionTitle;

/** Labels of the groups the alternative layout (Shift+4) rearranges */
const LABELS = {
  ethereum: "Ethereum",
  chains: "Chains",
  fundamentals: "Fundamentals",
  economics: "Economics",
} as const;

export const OVERVIEWS_LABEL = "Overviews";
const CHAIN_METRICS_LABEL = "Chain Metrics";
const ECONOMICS_OVERVIEW_HREF = "/economics";
const ECONOMICS_OVERVIEW_LABEL = "Economics Overview";
/** Placeholder page for now (app/(layout)/chain-list) */
const CHAIN_LIST_LINK: SidebarLink = {
  level: 1,
  type: "link",
  label: "Chain List",
  icon: "gtp-chain",
  href: "/chain-list",
};

const isGroup = (item: SidebarNavigationItem | undefined): item is SidebarMenuGroup => item?.type === "group";

/**
 * The alternative side nav layout toggled with Shift+4:
 * - "Ethereum" becomes "Overviews", with the Economics overview and a link to the chain list moved into it
 * - "Fundamentals" and the rest of "Economics" are combined into "Chain Metrics"
 * - the separate "Chains" and "Economics" groups go away
 * Anything it can't find is left as it is.
 */
export function toAlternativeNavigation(items: SidebarNavigationItem[]): SidebarNavigationItem[] {
  const byLabel = new Map(items.map((item) => [item.label, item]));
  const ethereum = byLabel.get(LABELS.ethereum);
  const chains = byLabel.get(LABELS.chains);
  const fundamentals = byLabel.get(LABELS.fundamentals);
  const economics = byLabel.get(LABELS.economics);
  if (!isGroup(ethereum) || !isGroup(fundamentals) || !isGroup(economics)) return items;

  const isEconomicsOverview = (child: GroupChild) =>
    child.type !== "title" && child.href === ECONOMICS_OVERVIEW_HREF;
  const economicsOverview = economics.children.find(isEconomicsOverview);

  const overviews: SidebarMenuGroup = {
    ...ethereum,
    label: OVERVIEWS_LABEL,
    isNew: ethereum.isNew || (isGroup(chains) && chains.isNew),
    children: [
      ...ethereum.children,
      ...(economicsOverview ? [{ ...economicsOverview, label: ECONOMICS_OVERVIEW_LABEL }] : []),
      CHAIN_LIST_LINK,
    ],
  };

  const chainMetrics: SidebarMenuGroup = {
    ...fundamentals,
    label: CHAIN_METRICS_LABEL,
    isNew: fundamentals.isNew || economics.isNew,
    children: [...fundamentals.children, ...economics.children.filter((child) => !isEconomicsOverview(child))],
  };

  return items.flatMap((item) => {
    if (item === ethereum) return [overviews];
    if (item === fundamentals) return [chainMetrics];
    if (item === chains || item === economics) return [];
    return [item];
  });
}
