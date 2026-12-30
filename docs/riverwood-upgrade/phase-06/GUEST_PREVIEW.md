# Guest preview

Route: `/admin/rooms/[id]/preview` (client page, admin session required).

Loads merged wizard draft via `loadWizard`, renders marketing-style summary with **Draft Preview — Not publicly visible** banner. Booking disabled. Does not expose drafts via public `/rooms/[slug]` APIs.