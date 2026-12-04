import { TOOL_PATHS } from '@/lib/tools';

/**
 * One navigation definition for every header.
 *
 * Both `MarketingHeader` and `ProductHeader` render `NAV_ITEMS` (the product
 * layer drops the Community entry), so a link is added once and cannot be
 * present in one header and missing from the other. Each header keeps its own
 * visual language — only the list is shared.
 */

export interface NavLink {
  href: string;
  label: string;
}

export interface NavItem extends NavLink {
  /** Present when the item is a dropdown (currently only Tools). */
  items?: NavLink[];
}

/** The grouped Tools menu, built from the single tool-path table. */
export const TOOLS_MENU: NavLink[] = [
  { href: TOOL_PATHS.hub, label: 'Tools Hub' },
  { href: TOOL_PATHS.calculators, label: 'Calculators' },
  { href: TOOL_PATHS.weight, label: 'Weight Calculator' },
  { href: TOOL_PATHS.billGenerator, label: 'Bill Generator' },
  { href: TOOL_PATHS.unitConverter, label: 'Unit Converter' },
];

/** The marketing-layer navigation, in order. */
export const NAV_ITEMS: NavItem[] = [
  { href: '/products', label: 'Products' },
  { href: '/suppliers', label: 'Suppliers' },
  { href: '/brands', label: 'Brands' },
  { href: '/prices', label: 'Prices' },
  { href: TOOL_PATHS.hub, label: 'Tools', items: TOOLS_MENU },
  { href: '/blog', label: 'Blog' },
  { href: '/community', label: 'Community' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

/**
 * The product/community layer navigation: the same list minus Community, which
 * is a marketing surface with its own feed.
 */
export const PRODUCT_NAV_ITEMS: NavItem[] = NAV_ITEMS.filter(
  (item) => item.href !== '/community',
);
