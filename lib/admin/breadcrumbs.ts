export type AdminCrumb = { label: string; href?: string };

export function getAdminBreadcrumbs(pathname: string): AdminCrumb[] {
  const crumbs: AdminCrumb[] = [{ label: "Dashboard", href: "/admin" }];

  if (pathname === "/admin") return crumbs;

  if (pathname.startsWith("/admin/rooms")) {
    crumbs.push({ label: "Room Types", href: "/admin/rooms" });
    if (pathname === "/admin/rooms/new") crumbs.push({ label: "Add Room Type" });
    else if (pathname.includes("/units")) crumbs.push({ label: "Physical Rooms", href: "/admin/rooms/units" });
    else if (pathname.includes("/villa")) crumbs.push({ label: "Entire Villa" });
    else if (pathname.includes("/mapping")) crumbs.push({ label: "Inventory Mapping" });
    else if (pathname.includes("/readiness")) crumbs.push({ label: "Inventory Readiness" });
    else if (pathname.includes("/edit")) crumbs.push({ label: "Edit Room Type" });
    return crumbs;
  }

  if (pathname.startsWith("/admin/rates")) {
    crumbs.push({ label: "Rates & Availability", href: "/admin/rates/plans" });
    if (pathname.startsWith("/admin/rates/calendar")) crumbs.push({ label: "Rates & Availability Calendar" });
    else if (pathname.startsWith("/admin/rates/preview")) crumbs.push({ label: "Pricing Preview" });
    else if (pathname.startsWith("/admin/rates/seasons")) crumbs.push({ label: "Seasonal Rates" });
    else if (pathname.startsWith("/admin/rates/weekend")) crumbs.push({ label: "Weekend Pricing" });
    else if (pathname.startsWith("/admin/rates/overrides")) crumbs.push({ label: "Daily Overrides" });
    else if (pathname.startsWith("/admin/rates/occupancy")) crumbs.push({ label: "Occupancy Pricing" });
    else if (pathname === "/admin/rates/plans/new") crumbs.push({ label: "Create Rate Plan" });
    else if (pathname.includes("/edit")) crumbs.push({ label: "Edit Rate Plan" });
    else if (pathname.startsWith("/admin/rates/plans/") && pathname !== "/admin/rates/plans") {
      crumbs.push({ label: "Rate Plan Details" });
    } else if (pathname === "/admin/rates" || pathname.startsWith("/admin/rates/plans")) {
      crumbs.push({ label: "Rate Plans" });
    }
    return crumbs;
  }

  if (pathname.startsWith("/admin/settings")) {
    crumbs.push({ label: "Settings", href: "/admin/settings/booking" });
    if (pathname === "/admin/settings/booking") crumbs.push({ label: "Booking settings" });
    return crumbs;
  }

  if (pathname.startsWith("/admin/bookings") || pathname.startsWith("/admin/reservations")) {
    crumbs.push({ label: "Reservations", href: "/admin/bookings" });
    if (pathname === "/admin/reservations/new" || pathname === "/admin/bookings/new") {
      crumbs.push({ label: "New reservation" });
    } else if (pathname === "/admin/reservations/calendar") {
      crumbs.push({ label: "Reservation calendar" });
    } else if (pathname !== "/admin/bookings" && pathname !== "/admin/reservations") {
      crumbs.push({ label: "Details" });
    }
    return crumbs;
  }

  return crumbs;
}

export function getAdminDocumentTitle(pathname: string): string {
  if (pathname === "/admin") return "Dashboard";
  if (pathname === "/admin/rooms") return "Room Types";
  if (pathname === "/admin/rooms/new") return "Add Room Type";
  if (pathname.includes("/admin/rooms/") && pathname.includes("/edit")) return "Edit Room Type";
  if (pathname === "/admin/bookings" || pathname === "/admin/reservations") return "Reservations";
  if (pathname === "/admin/reservations/new" || pathname === "/admin/bookings/new") return "New reservation";
  if (pathname === "/admin/reservations/calendar") return "Reservation calendar";
  if (pathname.startsWith("/admin/bookings/") || pathname.startsWith("/admin/reservations/")) {
    return "Reservation details";
  }
  if (pathname === "/admin/rates" || pathname === "/admin/rates/plans") return "Rate Plans";
  if (pathname === "/admin/rates/plans/new") return "Create Rate Plan";
  if (pathname.startsWith("/admin/rates/calendar")) return "Rates & Availability Calendar";
  if (pathname.startsWith("/admin/rates/preview")) return "Pricing Preview";
  if (pathname.startsWith("/admin/rates/seasons")) return "Seasonal Rates";
  if (pathname.startsWith("/admin/rates/weekend")) return "Weekend Pricing";
  if (pathname.startsWith("/admin/rates/overrides")) return "Daily Overrides";
  if (pathname.startsWith("/admin/rates/occupancy")) return "Occupancy Pricing";
  if (pathname === "/admin/settings/booking") return "Booking settings";
  if (pathname.includes("/admin/rates/plans/") && pathname.includes("/edit")) return "Edit Rate Plan";
  if (pathname.startsWith("/admin/rates/plans/")) return "Rate Plan Details";
  return "Administration";
}