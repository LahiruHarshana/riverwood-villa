export type MultiRoomOffer = {
  id: string;
  name: string;
  maxGuests: number;
  availableUnitCount: number;
  pricePerNight: number;
  currency?: string;
};

export type MultiRoomSelectionItem = {
  roomTypeId: string;
  quantity: number;
};

export type RecommendedCombination = {
  id: string;
  label: string;
  items: MultiRoomSelectionItem[];
  capacity: number;
  roomCount: number;
  nightlyTotal: number;
};

export function roomsNeededForGuests(maxGuestsPerRoom: number, guests: number): number {
  const capacity = Math.max(1, maxGuestsPerRoom);
  return Math.max(1, Math.ceil(Math.max(1, guests) / capacity));
}

export function selectedRoomCount(items: MultiRoomSelectionItem[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
}

export function combinedSelectionCapacity(
  items: MultiRoomSelectionItem[],
  offers: Array<Pick<MultiRoomOffer, "id" | "maxGuests">>
): number {
  const byId = new Map(offers.map((offer) => [offer.id, offer]));
  return items.reduce((sum, item) => {
    const offer = byId.get(item.roomTypeId);
    if (!offer || item.quantity < 1) return sum;
    return sum + offer.maxGuests * item.quantity;
  }, 0);
}

export function selectionFitsGuests(
  items: MultiRoomSelectionItem[],
  offers: Array<Pick<MultiRoomOffer, "id" | "maxGuests">>,
  guests: number
): boolean {
  return combinedSelectionCapacity(items, offers) >= guests;
}

export function missingCapacityMessage(selectedCapacity: number, guests: number): string | null {
  const missing = guests - selectedCapacity;
  if (missing <= 0) return null;
  return `Select at least ${missing} more guest capacity — add another room.`;
}

export function formatSelectionLabel(
  items: MultiRoomSelectionItem[],
  offers: Array<Pick<MultiRoomOffer, "id" | "name">>
): string {
  const byId = new Map(offers.map((offer) => [offer.id, offer.name]));
  return items
    .filter((item) => item.quantity > 0)
    .map((item) => `${item.quantity} × ${byId.get(item.roomTypeId) || "Room"}`)
    .join(" + ");
}

function combinationId(items: MultiRoomSelectionItem[]): string {
  return items
    .filter((item) => item.quantity > 0)
    .map((item) => `${item.roomTypeId}:${item.quantity}`)
    .sort()
    .join("|");
}

export function recommendRoomCombinations(
  offers: MultiRoomOffer[],
  guests: number,
  limit = 6
): RecommendedCombination[] {
  const available = offers.filter((offer) => offer.availableUnitCount > 0 && offer.maxGuests > 0);
  const combos: RecommendedCombination[] = [];
  const seen = new Set<string>();

  const push = (items: MultiRoomSelectionItem[]) => {
    const normalized = items.filter((item) => item.quantity > 0);
    if (!normalized.length) return;
    const id = combinationId(normalized);
    if (seen.has(id)) return;
    const capacity = combinedSelectionCapacity(normalized, available);
    if (capacity < guests) return;
    seen.add(id);
    combos.push({
      id,
      label: formatSelectionLabel(normalized, available),
      items: normalized,
      capacity,
      roomCount: selectedRoomCount(normalized),
      nightlyTotal: normalized.reduce((sum, item) => {
        const offer = available.find((row) => row.id === item.roomTypeId);
        return sum + (offer?.pricePerNight || 0) * item.quantity;
      }, 0),
    });
  };

  for (const offer of available) {
    const quantity = roomsNeededForGuests(offer.maxGuests, guests);
    if (offer.availableUnitCount >= quantity) {
      push([{ roomTypeId: offer.id, quantity }]);
    }
  }

  for (let i = 0; i < available.length; i += 1) {
    for (let j = i + 1; j < available.length; j += 1) {
      const left = available[i];
      const right = available[j];
      if (left.availableUnitCount >= 1 && right.availableUnitCount >= 1) {
        push([
          { roomTypeId: left.id, quantity: 1 },
          { roomTypeId: right.id, quantity: 1 },
        ]);
      }
    }
  }

  return combos
    .sort((a, b) => a.roomCount - b.roomCount || a.nightlyTotal - b.nightlyTotal || a.label.localeCompare(b.label))
    .slice(0, limit);
}
