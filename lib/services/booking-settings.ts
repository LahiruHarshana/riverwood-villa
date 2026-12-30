import type { ClientSession, Db } from "mongodb";
import { COLLECTION_NAMES } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import {
  describeSavedSettings,
  diffSettings,
  effectiveAdminConfirmationMode,
  effectivePublicBookingPolicy,
  previewBookingSettings,
  redactSettingsChange,
} from "@/lib/domain/settings/policy";
import {
  LEGACY_BOOKING_SETTINGS_DEFAULTS,
  type BookingSettingsDocument,
} from "@/lib/domain/settings/types";
import {
  bookingSettingsPreviewSchema,
  bookingSettingsSaveSchema,
  bookingSettingsSchema,
  parseBookingSettings,
} from "@/lib/validation/booking-settings";

export function getDefaultBookingSettings(): BookingSettingsDocument {
  const now = new Date();
  return {
    ...LEGACY_BOOKING_SETTINGS_DEFAULTS,
    createdAt: now,
    updatedAt: now,
  };
}

type SettingsCollection = {
  _id: "default";
} & Omit<BookingSettingsDocument, "_id">;

function mergeSettings(doc: Partial<SettingsCollection> | null): BookingSettingsDocument {
  const defaults = getDefaultBookingSettings();
  if (!doc) return defaults;
  return {
    ...defaults,
    ...doc,
    _id: "default",
    childPolicy: {
      ...defaults.childPolicy,
      ...doc.childPolicy,
    },
    cancellationPolicy: {
      ...defaults.cancellationPolicy,
      ...doc.cancellationPolicy,
    },
    noShowPolicy: {
      ...defaults.noShowPolicy,
      ...doc.noShowPolicy,
    },
    bankTransfer: {
      ...defaults.bankTransfer,
      ...doc.bankTransfer,
    },
    notifications: {
      ...defaults.notifications,
      ...doc.notifications,
    },
    featureFlags: {
      ...defaults.featureFlags,
      ...doc.featureFlags,
    },
    activation: {
      ...defaults.activation,
      ...doc.activation,
      publicBookingPolicyEnabled: false,
      automaticConfirmationActivated: false,
      publicRatePlansActivated: false,
    },
    version: typeof doc.version === "number" ? doc.version : 0,
    schemaVersion: typeof doc.schemaVersion === "number" ? doc.schemaVersion : defaults.schemaVersion,
  };
}

/**
 * Safe read: returns legacy-compatible defaults when document is missing.
 * Does not write to the database.
 */
export async function getBookingSettings(db: Db, session?: ClientSession): Promise<BookingSettingsDocument> {
  const doc = await db
    .collection(COLLECTION_NAMES.bookingSettings)
    .findOne({ _id: "default" } as Record<string, unknown>, { session });

  return mergeSettings(doc as unknown as SettingsCollection | null);
}

export async function getBookingSettingsView(db: Db) {
  const settings = await getBookingSettings(db);
  return {
    settings,
    policies: describeSavedSettings(settings),
    publicPolicy: effectivePublicBookingPolicy(settings),
    adminConfirmationMode: effectiveAdminConfirmationMode(settings),
    notices: [
      "Saving these settings does not activate Inventory V2, public rate plans, automatic public confirmation, or new public booking behavior.",
      "Public booking continues to use the legacy pending request path until a later activation gate.",
    ],
  };
}

/**
 * Idempotent initialization. Safe to call repeatedly.
 * Prefer running only against isolated/test or staging DBs via CLI tooling.
 */
export async function initializeBookingSettings(
  db: Db,
  options?: { session?: ClientSession; overwrite?: boolean }
): Promise<{ created: boolean; settings: BookingSettingsDocument }> {
  const existing = await db
    .collection(COLLECTION_NAMES.bookingSettings)
    .findOne({ _id: "default" } as Record<string, unknown>, { session: options?.session });

  if (existing && !options?.overwrite) {
    return { created: false, settings: await getBookingSettings(db, options?.session) };
  }

  const settings = getDefaultBookingSettings();
  await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
    { _id: "default" } as Record<string, unknown>,
    {
      $setOnInsert: settings,
      ...(options?.overwrite
        ? { $set: { ...settings, createdAt: (existing as { createdAt?: Date } | null)?.createdAt || settings.createdAt } }
        : {}),
    },
    { upsert: true, session: options?.session }
  );

  const saved = await getBookingSettings(db, options?.session);
  return { created: !existing, settings: saved };
}

function assertActivationLocked(next: BookingSettingsDocument, current: BookingSettingsDocument) {
  if (next.featureFlags.inventoryV2Ready && !current.featureFlags.inventoryV2Ready) {
    throw new DomainError("FEATURE_DISABLED", "Inventory V2 cannot be activated from booking settings.");
  }
  if (next.activation.automaticConfirmationActivated || next.activation.publicBookingPolicyEnabled || next.activation.publicRatePlansActivated) {
    throw new DomainError(
      "FEATURE_DISABLED",
      "Public booking policy, automatic confirmation and public rate plans cannot be activated in this phase."
    );
  }
}

export async function updateBookingSettings(
  db: Db,
  patch: Partial<BookingSettingsDocument>,
  options?: { session?: ClientSession }
): Promise<BookingSettingsDocument> {
  const current = await getBookingSettings(db, options?.session);
  const next = mergeSettings({
    ...current,
    ...patch,
    childPolicy: { ...current.childPolicy, ...patch.childPolicy },
    featureFlags: { ...current.featureFlags, ...patch.featureFlags },
    updatedAt: new Date(),
  });

  const { _id: _ignoredId, createdAt: _ignoredCreatedAt, updatedAt: _ignoredUpdatedAt, ...rest } = next;
  void _ignoredId;
  void _ignoredCreatedAt;
  void _ignoredUpdatedAt;
  const parsed = bookingSettingsSchema.safeParse(rest);
  if (!parsed.success) {
    throw new DomainError("VALIDATION_ERROR", "Invalid booking settings.", { details: parsed.error.issues });
  }

  await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
    { _id: "default" } as Record<string, unknown>,
    {
      $set: { ...next, _id: "default" },
      $setOnInsert: { createdAt: current.createdAt || new Date() },
    },
    { upsert: true, session: options?.session }
  );

  return getBookingSettings(db, options?.session);
}

export async function saveBookingSettings(
  db: Db,
  raw: unknown,
  actor: { uid: string; email?: string }
): Promise<BookingSettingsDocument> {
  const input = bookingSettingsSaveSchema.parse(raw);
  await initializeBookingSettings(db);
  const current = await getBookingSettings(db);
  if (current.version !== input.expectedVersion) {
    throw new DomainError("STALE_VERSION", "Booking settings were updated by someone else. Reload and try again.");
  }

  const proposed = parseBookingSettings({
    ...input.settings,
    physicalMappingApproved: current.physicalMappingApproved,
    physicalMappingApprovedAt: current.physicalMappingApprovedAt,
    physicalMappingApprovedBy: current.physicalMappingApprovedBy,
    inventoryMigrationReconciled: current.inventoryMigrationReconciled,
    featureFlags: current.featureFlags,
    activation: current.activation,
    version: current.version,
    schemaVersion: 2,
  });
  assertActivationLocked(
    {
      ...current,
      ...proposed,
      featureFlags: input.settings.featureFlags,
      activation: input.settings.activation,
    },
    current
  );

  const next: BookingSettingsDocument = {
    ...current,
    ...proposed,
    _id: "default",
    physicalMappingApproved: current.physicalMappingApproved,
    physicalMappingApprovedAt: current.physicalMappingApprovedAt,
    physicalMappingApprovedBy: current.physicalMappingApprovedBy,
    inventoryMigrationReconciled: current.inventoryMigrationReconciled,
    featureFlags: {
      inventoryV2Ready: current.featureFlags.inventoryV2Ready,
    },
    activation: {
      publicBookingPolicyEnabled: false,
      automaticConfirmationActivated: false,
      publicRatePlansActivated: false,
    },
    version: current.version + 1,
    schemaVersion: 2,
    createdAt: current.createdAt,
    updatedAt: new Date(),
  };

  const result = await db.collection(COLLECTION_NAMES.bookingSettings).updateOne(
    { _id: "default", $or: [{ version: current.version }, { version: { $exists: false } }] } as Record<string, unknown>,
    { $set: next }
  );
  if (result.matchedCount === 0) {
    throw new DomainError("STALE_VERSION", "Booking settings were updated by someone else. Reload and try again.");
  }

  await db.collection(COLLECTION_NAMES.bookingSettingsEvents).insertOne({
    settingsId: "default",
    actorUid: actor.uid,
    actorEmail: actor.email || null,
    previousVersion: current.version,
    nextVersion: next.version,
    changes: diffSettings(current, next),
    snapshot: redactSettingsChange({
      confirmationMode: next.confirmationMode,
      minStayNights: next.minStayNights,
      maxStayNights: next.maxStayNights,
      taxPercent: next.taxPercent,
      depositEnabled: next.depositEnabled,
      bankTransfer: next.bankTransfer,
    }),
    createdAt: new Date(),
  });

  return getBookingSettings(db);
}

export async function previewSavedBookingSettings(db: Db, raw: unknown) {
  const input = bookingSettingsPreviewSchema.parse(raw);
  const current = await getBookingSettings(db);
  const proposed = parseBookingSettings({
    ...input.settings,
    physicalMappingApproved: current.physicalMappingApproved,
    physicalMappingApprovedAt: current.physicalMappingApprovedAt,
    physicalMappingApprovedBy: current.physicalMappingApprovedBy,
    inventoryMigrationReconciled: current.inventoryMigrationReconciled,
    featureFlags: current.featureFlags,
    activation: {
      publicBookingPolicyEnabled: false,
      automaticConfirmationActivated: false,
      publicRatePlansActivated: false,
    },
    version: current.version,
    schemaVersion: 2,
  });
  return previewBookingSettings({
    ...current,
    ...proposed,
    createdAt: current.createdAt,
    updatedAt: current.updatedAt,
  });
}

export async function listBookingSettingsHistory(db: Db) {
  const events = await db
    .collection(COLLECTION_NAMES.bookingSettingsEvents)
    .find({})
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  return events.map((event) => ({
    id: String(event._id),
    actorUid: event.actorUid,
    actorEmail: event.actorEmail || null,
    previousVersion: event.previousVersion,
    nextVersion: event.nextVersion,
    changes: event.changes || [],
    createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : event.createdAt,
  }));
}
