"use client";
import Link from 'next/link';
import { SidebarLink, SidebarChainLink } from '@/lib/transform-navigation';
import { GTPIcon } from '@/components/layout/GTPIcon';
import { usePathname } from 'next/navigation';
import {
  useFloating, FloatingPortal, offset, shift, autoUpdate, hide,
  useHover, useInteractions, useDismiss
} from '@floating-ui/react';
import { useMaster } from '@/contexts/MasterContext';
import { useUIStore } from '@/contexts/UIContext';
import { useTooltipContext } from './Sidebar';
import { DropdownArrow } from '../layout/SidebarMenuGroup';
import { useState } from 'react';
import { useTheme } from 'next-themes';
import NewBadge from './NewBadge';
import BookmarkedIndicator from '@/components/bookmarks/BookmarkedIndicator';
import { AnimatePresence } from 'framer-motion';
import { useIsStaleSession } from '@/hooks/useIsStaleSession';
import { track } from '@/lib/tracking';

type Props = {
  item: SidebarLink | SidebarChainLink; // level 1 only
  isOpen: boolean;
  isParentExpanded: boolean;
  groupLabel?: string;
  onClose?: () => void;
  /** Replaces the default click tracking (e.g. anonymous tracking for bookmarks) */
  onTrackClick?: () => void;
};

const SidebarSubItem = ({ item, isOpen, isParentExpanded, groupLabel, onClose, onTrackClick }: Props) => {
  const isStale = useIsStaleSession();
  const { href, icon, label } = item;
  // console.log('item', item);
  const isChain = item.type === 'chain-link';
  const chainKey = isChain ? item.key : undefined;

  const isMobile = useUIStore((state) => state.isMobile);
  const { activeTooltipId, setActiveTooltipId } = useTooltipContext();
  const tooltipId = href;
  const isTooltipOpen = activeTooltipId === tooltipId;

  const pathname = usePathname();
  const { AllChainsByKeys } = useMaster();
  const chainColors = chainKey && AllChainsByKeys?.[chainKey]?.colors ? AllChainsByKeys[chainKey].colors : null;
  const isActive = pathname === href;
  const { resolvedTheme } = useTheme();

  const [isHovered, setIsHovered] = useState(false);
  const isIconHovered = isHovered || isTooltipOpen;
  const shouldUseChainColor = !!chainColors && (isIconHovered || isActive);
  const showBadge = item.isNew && isOpen && isParentExpanded && !isActive;

  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open: isTooltipOpen,
    onOpenChange: (open) => setActiveTooltipId(open ? tooltipId : null),
    placement: 'right-end',
    middleware: [offset({ mainAxis: -46 }), shift(), hide()],
    whileElementsMounted: autoUpdate,
    strategy: 'fixed',
  });

  // Separate floating instance for badge positioning
  const { refs: badgeRefs, floatingStyles: badgeFloatingStyles } = useFloating({
    open: showBadge,
    placement: 'right',
    middleware: [offset({ mainAxis: -24, crossAxis: -8 }), hide()],
    whileElementsMounted: (reference, floating, update) =>
      autoUpdate(reference, floating, update, { animationFrame: true }),
    strategy: 'fixed',
  });

  const hover = useHover(context, { enabled: !isOpen });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, dismiss]);

  // level-1 visual constants
  const containerPadding = ''; //isChain ? 'pl-[3px]' : 'pl-[5px]';
  const iconContainer = 'relative size-[26px] min-w-[26px] min-h-[26px] bg-color-ui-active rounded-full';
  const chainItemClasses = isChain ? '!h-[26px] !pl-0 !pr-0 !ml-[6px]' : 'ml-[1px]';
  const inactiveClasses = `text-color-text-primary ${isOpen ? 'hover:bg-color-ui-hover' : ''}`;
  const activeClasses = 'bg-color-ui-active text-color-text-primary';

  const RowContent = (
    <div className={`group flex items-center w-full rounded-l-full md:rounded-r-none rounded-r-full h-[36px] md:pl-[5px] pr-[15px] py-[3px] ${isActive ? activeClasses : inactiveClasses} ${chainItemClasses} relative`}>
      <div className={`${iconContainer}`}>
      <GTPIcon
        icon={icon}
        size={"sm"}
        containerClassName='absolute left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%]'
        className={chainColors ? (shouldUseChainColor ? `text-[${chainColors[resolvedTheme === "dark" ? "dark" : "light"][1]}]` : 'text-color-text-primary') : 'text-color-text-primary'}
        style={{ color: shouldUseChainColor ? chainColors![resolvedTheme === "dark" ? "dark" : "light"][1] : 'rgb(var(--text-primary))'}}
      />
      </div>
      <div className={`flex flex-1 min-w-0 items-center whitespace-nowrap heading-large-xs overflow-hidden transition-opacity duration-200 pl-[15px] ${isOpen ? 'opacity-100' : 'opacity-0'}`}>
        {label}
        <BookmarkedIndicator href={href} className="ml-[8px]" />
        {/* New Badge (Mobile) */}
        {item.isNew && isMobile && (
          <span className={`px-[5px] py-[2px] heading-xxs mx-[10px] rounded-full bg-gradient-to-b from-[#FE5468] to-[#FFDF27] text-[rgb(var(--ui-active))] uppercase tracking-wide transition-opacity duration-100 ${showBadge ? "opacity-100" : "opacity-0"}`}>
            New
          </span>
        )}
      </div>
    </div>
  );

  const TooltipContent = () => (
    <div className={`${containerPadding}`}> 
      <div className={`group flex items-center w-full rounded-full h-[36px] bg-color-ui-hover md:pl-[5px] pr-[15px] py-[3px] ${chainItemClasses}`}>
      <div className={`${iconContainer}`}>
      <GTPIcon 
        icon={icon} 
        size={"sm"} 
        containerClassName='absolute left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%]'
        className={chainColors ? (shouldUseChainColor ? `text-[${chainColors[resolvedTheme === "dark" ? "dark" : "light"][1]}]` : 'text-color-text-secondary') : 'text-color-text-secondary'}
        style={{ color: shouldUseChainColor ? chainColors![resolvedTheme === "dark" ? "dark" : "light"][1] : 'rgb(var(--text-secondary))'}} 
      />
      </div>
      <div className={`flex min-w-0 items-center whitespace-nowrap heading-large-xs pl-[15px] pr-[15px]`}>
        {label}
      </div>
    </div>
    </div>
  );

  // Combine refs for both tooltip and badge
  const setRefs = (el: HTMLAnchorElement | null) => {
    refs.setReference(el);
    badgeRefs.setReference(el);
  };

  return (
    <div className={`${containerPadding}`}>
      <Link
        ref={setRefs}
        {...getReferenceProps()}
        href={href}
        prefetch={isStale ? false : undefined}
        className={``}
        onClick={() => {
          if (onTrackClick) {
            onTrackClick();
            onClose?.();
            return;
          }
          track("clicked Sidebar Item", {
            item: groupLabel ? `${groupLabel} > ${label}` : label,
            location: isMobile ? "mobile sidebar" : "desktop sidebar",
            page: pathname,
          });
          onClose?.();
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {RowContent}
      </Link>

      <FloatingPortal id="sidebar-items-portal">
        {context.open && !middlewareData.hide?.referenceHidden && (
          <div ref={refs.setFloating} {...getFloatingProps()} style={{ ...floatingStyles, pointerEvents: 'none' }} className="z-50">
            <TooltipContent />
          </div>
        )}
      </FloatingPortal>

      {/* Badge rendered in portal to escape overflow-hidden parent - only show on desktop */}
      {/* z-index 100: above content/footer, below show-loading (200) */}
      <FloatingPortal id="sidebar-items-portal">
        <AnimatePresence>
          {showBadge && !isMobile && (
            <div
              ref={badgeRefs.setFloating}
              className='z-sidebar-new-badge'
              style={{
                ...badgeFloatingStyles,
                pointerEvents: 'none',
              }}
            >
              <NewBadge badgeId={`sidebar-subitem-${label}`} />
            </div>
          )}
        </AnimatePresence>
      </FloatingPortal>
      </div>
  );
};

export default SidebarSubItem;
