# Phase 01 — Room Creation Wizard

**Route:** `/admin/rooms/new`, `/admin/rooms/[id]/edit`  
**UX:** Multi-step, save draft, resume via `wizardStep`, unsaved-changes guard, progress %, publish gate.

## Draft vs publish requirements

| Requirement | Draft | Publish |
|-------------|-------|---------|
| Name + slug | Required | Required |
| At least 1 physical unit | Optional | Required (≥1 in_service) |
| Base price + currency | Optional | Required |
| Description (min length) | Optional | Required |
| Cover photo | Optional | Recommended (warn) |
| Max guests / beds | Optional | Required |
| Lifecycle | `draft` | `published` |

## Steps overview

1. Room details  
2. Beds and occupancy  
3. Bathroom and facilities  
4. Amenities and features  
5. Photos and media  
6. Physical rooms  
7. Pricing and policies  
8. Review and publish  

---

## Field catalog (selected critical fields)

### Step 01 — Room details

| Field | Label | Input | Type | Required | Validation | Default | DB | Public |
|-------|-------|-------|------|----------|------------|---------|-----|--------|
| category | Room category | select/text | string | draft no | — | — | rooms.category | no |
| name | Public display name | text | string | draft yes | min 1 | — | rooms.name | yes |
| internalName | Internal name | text | string | no | — | =name | rooms.internalName | no |
| physicalRoomCountHint | Number of physical rooms | number | int | draft no | ≥1 when set | 1 | drives unit bulk create | no |
| sizeValue / sizeUnit | Room size | number + select | | no | >0 | sqm | rooms | optional |
| bedrooms / bathrooms / livingRooms | Counts | number | int | publish beds/bath | ≥0 | 1/1/0 | rooms | yes |
| smokingPolicy | Smoking | select | enum | no | | non_smoking | rooms | yes |
| shortDescription | Short description | textarea | string | publish warn | max 280 | | rooms | yes |
| description | Full description | textarea | string | publish | min 20 | | rooms | yes |
| slug | URL slug | text | string | draft yes | slug pattern, unique | auto | rooms.slug | URL |

### Step 02 — Beds and occupancy

| Field | Notes |
|-------|-------|
| maxGuests, maxAdults, maxChildren, maxInfants | Publish requires coherent totals |
| bedrooms[].beds[] | Per-bedroom: type + qty |
| alternativeConfigurations[] | Mutually exclusive alternatives — **do not** sum into capacity |
| extraBedAvailable / extraBedQty | |
| babyCotAvailable / babyCotQty | |

Bed types: single, double, queen, king, twin, sofa, bunk, other.

### Step 03 — Bathroom

Booleans/enums: private/shared/ensuite, toilet, shower, bathtub, hotWater, towels, toiletries, hairdryer, custom list.

### Step 04 — Amenities

Searchable multi-select from `roomAmenities` by category; allow custom amenity create (admin).

### Step 05 — Photos

Extend `ImageUploader`: drag reorder, cover flag, category, alt, progress, failure retry. Store `media[]`; keep `images[]` sync for legacy public. Never delete Cloudinary asset if referenced elsewhere.

### Step 06 — Physical rooms

Grid: roomNumber, internalName, floor, section, status, notes. Bulk create N rooms with suggested numbers (`R1`…). Unique roomNumber property-wide.

### Step 07 — Pricing

basePriceMinor, currency, linked ratePlanIds, child/extra bed defaults, min/max stay defaults, policy refs.

### Step 08 — Review

Checklist of missing publish fields; preview link; Save draft / Publish.

## Edit / duplicate

Same wizard; duplicate resets lifecycle to draft, new slug, empty units until Step 06.