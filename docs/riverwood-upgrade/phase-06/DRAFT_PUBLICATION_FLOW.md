# Draft and publication flow

Unchanged core: `roomDrafts` for published-room edits, `publishRoomFromWizard` transactional publish to `rooms`, `STALE_VERSION` on conflicting saves. Phase 06 adds `evaluatePublicationEligibility` for review UI and multi-unit inventory blocker when V2 disabled.