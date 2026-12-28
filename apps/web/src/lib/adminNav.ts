/**
 * Admin/staff console navigation — one registry, one source of truth.
 *
 * Every console page reads its nav from here, so a route can never appear in one
 * page's header and be missing from another's. `enabled: false` marks a **slot**:
 * the destination is real and reachable (it renders an honest "Planned" card),
 * but it carries no feature and must never render invented figures.
 *
 * Icons are stored as keys, not components: this module is imported by a client
 * component (`AdminShell`), and a component reference would not survive the
 * server → client boundary.
 */

export type AdminRoleName = 'admin' | 'staff';

export type AdminNavIcon =
  | 'shield'
  | 'desk'
  | 'scroll'
  | 'moderation'
  | 'tasks'
  | 'analytics'
  | 'staff'
  | 'photo';

export interface AdminNavItem {
  href: string;
  label: string;
  description: string;
  icon: AdminNavIcon;
  /** Roles that may see the entry (the page still re-checks with `requireAdminRole`). */
  roles: AdminRoleName[];
  /** `false` = a slot with no feature behind it yet. */
  enabled: boolean;
}

export const ADMIN_NAV: AdminNavItem[] = [
  {
    href: '/admin',
    label: 'Cockpit',
    description: 'Platform counts, read from live rows.',
    icon: 'shield',
    roles: ['admin'],
    enabled: true,
  },
  {
    href: '/trade-desk',
    label: 'Trade Desk',
    description: 'The RFQ inbox, quotes and order desk.',
    icon: 'desk',
    roles: ['admin', 'staff'],
    enabled: true,
  },
  {
    href: '/admin/moderation',
    label: 'Moderation',
    description: 'Complaints, abuse reports, quality claims and community content.',
    icon: 'moderation',
    roles: ['admin'],
    enabled: true,
  },
  {
    href: '/admin/erp-audit',
    label: 'ERP Audit',
    description: 'Who changed what, across the ledger and stock trails.',
    icon: 'scroll',
    roles: ['admin'],
    enabled: true,
  },
  {
    href: '/admin/catalogue/photos',
    label: 'Product photos',
    description: 'Upload a photo against a SKU; it lands in the product-images bucket.',
    icon: 'photo',
    roles: ['admin'],
    enabled: true,
  },
  {
    href: '/staff',
    label: 'Staff Access',
    description: 'Grant or revoke console access.',
    icon: 'staff',
    roles: ['admin', 'staff'],
    enabled: true,
  },
];

/**
 * The two planned slots. They are deliberately NOT in `ADMIN_NAV`: a wrapped
 * "Planned" pill in the primary nav reads like a broken link. The pages still
 * exist and are linked from the Cockpit's "Planned" note instead.
 */
export const PLANNED_SLOTS: AdminNavItem[] = [
  {
    href: '/admin/tasks',
    label: 'Tasks & follow-ups',
    description: 'Planned. No task workflow exists yet.',
    icon: 'tasks',
    roles: ['admin'],
    enabled: false,
  },
  {
    href: '/admin/analytics',
    label: 'Database analytics',
    description: 'Planned. No analytics queries exist yet.',
    icon: 'analytics',
    roles: ['admin'],
    enabled: false,
  },
];

/** The entries a given role may see, in registry order. */
export function adminNavFor(role: AdminRoleName): AdminNavItem[] {
  return ADMIN_NAV.filter((item) => item.roles.includes(role));
}

/** The slot this pathname is, if it is one — used to render the Planned card. */
export function plannedSlotFor(pathname: string): AdminNavItem | null {
  const match = ADMIN_NAV.find((item) => item.href === pathname);
  return match && !match.enabled ? match : null;
}
