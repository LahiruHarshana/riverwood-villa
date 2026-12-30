# Legacy amenity compatibility

`resolveRoomAmenities` merges `amenityIds` and free-text `amenities[]` without removing legacy strings. Public `lib/public-rooms.ts` still emits string arrays for consumers.