import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  PlaneLanding,
  PlaneTakeoff,
  BedDouble,
  Plus,
  ExternalLink,
  Tags,
  Eye,
  Sun,
  CalendarRange,
  Users,
  CalendarClock,
  Settings,
} from "lucide-react";

export type AdminNavAvailability = "active" | "hidden";

export type AdminNavItem = {
  id: string;
  label: string;
  href?: string;
  icon: LucideIcon;
  availability: AdminNavAvailability;
  children?: AdminNavItem[];
  /** Match pathname prefix for active state */
  matchPaths?: string[];
};

export type AdminNavGroup = {
  id: string;
  label: string;
  items: AdminNavItem[];
};

function bookingListHref(query: Record<string, string>) {
  const params = new URLSearchParams(query);
  return `/admin/bookings?${params.toString()}`;
}

/** Central navigation model — only `active` items render in the shell. */
export const adminNavigationGroups: AdminNavGroup[] = [
  {
    id: "main",
    label: "Main",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "/admin",
        icon: LayoutDashboard,
        availability: "active",
        matchPaths: ["/admin"],
      },
      {
        id: "reservations",
        label: "Reservations",
        icon: CalendarDays,
        availability: "active",
        matchPaths: ["/admin/bookings", "/admin/reservations"],
        children: [
          {
            id: "reservations-all",
            label: "All Reservations",
            href: bookingListHref({}),
            icon: CalendarDays,
            availability: "active",
          },
          {
            id: "reservations-pending",
            label: "Pending Requests",
            href: bookingListHref({ status: "pending" }),
            icon: Clock,
            availability: "active",
          },
          {
            id: "reservations-confirmed",
            label: "Confirmed",
            href: bookingListHref({ status: "confirmed" }),
            icon: CheckCircle2,
            availability: "active",
          },
          {
            id: "reservations-cancelled",
            label: "Cancelled",
            href: bookingListHref({ status: "cancelled" }),
            icon: XCircle,
            availability: "active",
          },
          {
            id: "reservations-arrivals",
            label: "Arrivals",
            href: bookingListHref({ view: "arrivals_today" }),
            icon: PlaneLanding,
            availability: "active",
          },
          {
            id: "reservations-departures",
            label: "Departures",
            href: bookingListHref({ view: "departures_today" }),
            icon: PlaneTakeoff,
            availability: "active",
          },
          {
            id: "reservations-add",
            label: "Add Reservation",
            href: "/admin/reservations/new",
            icon: Plus,
            availability: "active",
          },
          {
            id: "reservations-calendar",
            label: "Reservation Calendar",
            href: "/admin/reservations/calendar",
            icon: CalendarDays,
            availability: "active",
          },
        ],
      },
    ],
  },
  {
    id: "rates",
    label: "Rates & Availability",
    items: [
      {
        id: "rates-availability",
        label: "Rates & Availability",
        icon: Tags,
        availability: "active",
        matchPaths: ["/admin/rates"],
        children: [
          {
            id: "rate-plans",
            label: "Rate Plans",
            href: "/admin/rates/plans",
            icon: Tags,
            availability: "active",
            matchPaths: ["/admin/rates/plans", "/admin/rates"],
          },
          {
            id: "rates-calendar",
            label: "Rates & Availability Calendar",
            href: "/admin/rates/calendar",
            icon: CalendarDays,
            availability: "active",
            matchPaths: ["/admin/rates/calendar"],
          },
          {
            id: "seasonal-rates",
            label: "Seasonal Rates",
            href: "/admin/rates/seasons",
            icon: Sun,
            availability: "active",
            matchPaths: ["/admin/rates/seasons"],
          },
          {
            id: "weekend-pricing",
            label: "Weekend Pricing",
            href: "/admin/rates/weekend",
            icon: CalendarClock,
            availability: "active",
            matchPaths: ["/admin/rates/weekend"],
          },
          {
            id: "daily-overrides",
            label: "Daily Overrides",
            href: "/admin/rates/overrides",
            icon: CalendarRange,
            availability: "active",
            matchPaths: ["/admin/rates/overrides"],
          },
          {
            id: "occupancy-pricing",
            label: "Occupancy Pricing",
            href: "/admin/rates/occupancy",
            icon: Users,
            availability: "active",
            matchPaths: ["/admin/rates/occupancy"],
          },
          {
            id: "pricing-preview",
            label: "Pricing Preview",
            href: "/admin/rates/preview",
            icon: Eye,
            availability: "active",
            matchPaths: ["/admin/rates/preview"],
          },
        ],
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    items: [
      {
        id: "booking-settings",
        label: "Booking Settings",
        href: "/admin/settings/booking",
        icon: Settings,
        availability: "active",
        matchPaths: ["/admin/settings/booking"],
      },
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    items: [
      {
        id: "room-types",
        label: "Rooms & Units",
        icon: BedDouble,
        availability: "active",
        matchPaths: ["/admin/rooms"],
        children: [
          {
            id: "room-types-list",
            label: "Room Types",
            href: "/admin/rooms",
            icon: BedDouble,
            availability: "active",
          },
          {
            id: "room-types-add",
            label: "Add Room Type",
            href: "/admin/rooms/new",
            icon: Plus,
            availability: "active",
          },
          {
            id: "physical-rooms",
            label: "Physical Rooms",
            href: "/admin/rooms/units",
            icon: BedDouble,
            availability: "active",
            matchPaths: ["/admin/rooms/units"],
          },
          {
            id: "entire-villa",
            label: "Entire Villa",
            href: "/admin/rooms/villa",
            icon: BedDouble,
            availability: "active",
            matchPaths: ["/admin/rooms/villa"],
          },
          {
            id: "inventory-mapping",
            label: "Inventory Mapping",
            href: "/admin/rooms/mapping",
            icon: BedDouble,
            availability: "active",
            matchPaths: ["/admin/rooms/mapping"],
          },
          {
            id: "amenities-catalog",
            label: "Amenities",
            href: "/admin/rooms/amenities",
            icon: BedDouble,
            availability: "active",
            matchPaths: ["/admin/rooms/amenities"],
          },
          {
            id: "inventory-readiness",
            label: "Inventory Readiness",
            href: "/admin/rooms/readiness",
            icon: BedDouble,
            availability: "active",
            matchPaths: ["/admin/rooms/readiness"],
          },
        ],
      },
    ],
  },
];

export const adminUtilityLinks = [
  {
    id: "view-website",
    label: "View Website",
    href: "/",
    icon: ExternalLink,
    external: true,
  },
] as const;

export function filterActiveNav(groups: AdminNavGroup[]): AdminNavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => item.availability === "active")
        .map((item) => ({
          ...item,
          children: item.children?.filter((child) => child.availability === "active"),
        })),
    }))
    .filter((group) => group.items.length > 0);
}

export function isNavItemActive(pathname: string, item: AdminNavItem): boolean {
  const paths = item.matchPaths ?? (item.href ? [item.href.split("?")[0]] : []);
  if (paths.some((p) => (p === "/admin" ? pathname === "/admin" : pathname.startsWith(p)))) {
    return true;
  }
  if (item.children?.some((child) => child.href && isHrefActive(pathname, child.href))) {
    return true;
  }
  return Boolean(item.href && isHrefActive(pathname, item.href));
}

export function isHrefActive(pathname: string, href: string): boolean {
  const [path, query] = href.split("?");
  if (!pathname.startsWith(path)) return false;
  if (!query || pathname !== path) return pathname === path || pathname.startsWith(`${path}/`);
  return pathname === path;
}