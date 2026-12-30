"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MoreHorizontal, ExternalLink, Pencil, BedDouble } from "lucide-react";
import type { Room } from "@/lib/firestore/rooms";
import { formatMoney } from "@/lib/admin/format";
import { AdminStatusBadge } from "@/components/admin/ui/AdminStatusBadge";

type RoomTypesTableProps = {
  rooms: Room[];
};

export function RoomTypesTable({ rooms }: RoomTypesTableProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...rooms].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)),
    [rooms]
  );

  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="admin-ops-table">
          <thead>
            <tr>
              <th>Room type</th>
              <th>Capacity</th>
              <th>Physical units</th>
              <th>Rate</th>
              <th>Inventory</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((room) => {
              const cover = room.images?.[0];
              const lifecycle = room.lifecycleStatus;
              const published =
                lifecycle === "published" || (!lifecycle && room.isAvailable !== false);
              const isDraft = lifecycle === "draft";
              return (
                <tr key={room.id}>
                  <td>
                    <div className="flex items-center gap-3 min-w-[14rem]">
                      <div className="relative h-11 w-16 rounded-md overflow-hidden bg-slate-100 shrink-0">
                        {cover ? (
                          <Image src={cover} alt="" fill className="object-cover" sizes="64px" />
                        ) : (
                          <ThumbPlaceholder />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{room.name}</p>
                        <p className="text-xs truncate" style={{ color: "var(--ops-muted)" }}>
                          /{room.slug}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="text-sm">
                      {room.bedrooms} bd · {room.bathrooms} ba · {room.maxGuests} guests
                    </span>
                  </td>
                  <td className="text-sm">
                    {room.inServicePhysicalUnits ?? 0} in service
                    <span className="block text-xs" style={{ color: "var(--ops-muted)" }}>
                      {room.totalPhysicalUnits ?? 0} configured
                    </span>
                  </td>
                  <td>{formatMoney(room.pricePerNight, room.currency || "USD")}</td>
                  <td>
                    <InventorySetupBadge state={room.inventorySetupState} published={published} />
                  </td>
                  <td>
                    <AdminStatusBadge
                      status={isDraft ? "pending" : published ? "published" : "unpublished"}
                      label={isDraft ? "Draft" : published ? "Published" : "Unpublished"}
                    />
                  </td>
                  <td className="text-right">
                    <RoomRowMenu
                      room={room}
                      open={openMenuId === room.id}
                      onToggle={() => setOpenMenuId((current) => (current === room.id ? null : room.id))}
                      onClose={() => setOpenMenuId(null)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {sorted.map((room) => {
          const cover = room.images?.[0];
          const lifecycle = room.lifecycleStatus;
          const published =
            lifecycle === "published" || (!lifecycle && room.isAvailable !== false);
          const isDraft = lifecycle === "draft";
          return (
            <article key={room.id} className="admin-ops-card p-4">
              <div className="flex gap-3">
                <div className="relative h-16 w-20 rounded-md overflow-hidden bg-slate-100 shrink-0">
                  {cover ? <Image src={cover} alt="" fill className="object-cover" sizes="80px" /> : <ThumbPlaceholder />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{room.name}</h3>
                      <p className="text-xs" style={{ color: "var(--ops-muted)" }}>
                        {room.bedrooms} bd · {room.maxGuests} guests
                      </p>
                    </div>
                    <AdminStatusBadge
                      status={isDraft ? "pending" : published ? "published" : "unpublished"}
                      label={isDraft ? "Draft" : published ? "Published" : "Unpublished"}
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold">{formatMoney(room.pricePerNight, room.currency || "USD")}</p>
                  <RoomCardLinks room={room} />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function InventorySetupBadge({
  state,
  published,
}: {
  state?: Room["inventorySetupState"];
  published: boolean;
}) {
  if (state === "configured") {
    return <AdminStatusBadge status="published" label="Configured" />;
  }
  if (published || state === "mapping_required") {
    return <AdminStatusBadge status="pending" label="Mapping required" />;
  }
  return <AdminStatusBadge status="inactive" label="Not configured" />;
}

function ThumbPlaceholder() {
  return (
    <div className="h-full w-full grid place-items-center text-slate-400">
      <BedDouble className="h-4 w-4" />
    </div>
  );
}

function RoomCardLinks({ room }: { room: Room }) {
  return (
    <div className="mt-3 flex gap-2">
      <Link href={`/admin/rooms/${room.id}/edit`} className="admin-btn admin-btn-secondary text-xs">
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Link>
      <a
        href={`/rooms/${room.slug}`}
        target="_blank"
        rel="noopener noreferrer"
        className="admin-btn admin-btn-ghost text-xs"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Preview
      </a>
    </div>
  );
}

function RoomRowMenu({
  room,
  open,
  onToggle,
  onClose,
}: {
  room: Room;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  return (
    <div className="relative inline-block">
      <button type="button" className="admin-ops-icon-btn" onClick={onToggle} aria-label="Room actions">
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <>
          <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Close menu" onClick={onClose} />
          <div className="absolute right-0 z-20 mt-1 min-w-[10rem] admin-ops-dropdown p-1">
            <Link href={`/admin/rooms/${room.id}/edit`} className="admin-ops-dropdown-item" onClick={onClose}>
              Edit room type
            </Link>
            <a
              href={`/rooms/${room.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-ops-dropdown-item"
              onClick={onClose}
            >
              Preview public page
            </a>
          </div>
        </>
      ) : null}
    </div>
  );
}