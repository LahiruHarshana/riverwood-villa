import type { RoomWizardFormValues } from "@/lib/validation/room-wizard";
import type { WizardSaveResult } from "@/lib/services/room-wizard-persistence";

export type WizardLoadResponse = {
  roomId: string;
  lifecycleStatus: string;
  merged: RoomWizardFormValues;
  hasUnpublishedDraft: boolean;
  version: number;
  lastSavedAt?: string;
};

export class WizardRequestError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "WizardRequestError";
    this.status = status;
    this.code = code;
  }
}

async function parseError(response: Response): Promise<never> {
  const data = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
  throw new WizardRequestError(data.error || `Request failed (${response.status})`, response.status, data.code);
}

export async function createWizardDraft(payload: RoomWizardFormValues): Promise<WizardSaveResult> {
  const response = await fetch("/api/admin/room-wizard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok) await parseError(response);
  return response.json() as Promise<WizardSaveResult>;
}

export async function loadWizard(roomId: string): Promise<WizardLoadResponse> {
  const response = await fetch(`/api/admin/room-wizard/${roomId}`, { cache: "no-store" });
  if (response.status === 404) throw new Error("Room not found");
  if (!response.ok) await parseError(response);
  return response.json() as Promise<WizardLoadResponse>;
}

export async function saveWizardDraft(
  roomId: string,
  payload: RoomWizardFormValues,
  expectedVersion?: number
): Promise<WizardSaveResult> {
  const response = await fetch(`/api/admin/room-wizard/${roomId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, expectedVersion }),
  });
  if (!response.ok) await parseError(response);
  return response.json() as Promise<WizardSaveResult>;
}

export async function publishWizardRoom(
  roomId: string,
  payload: RoomWizardFormValues,
  expectedVersion?: number
): Promise<WizardSaveResult> {
  const response = await fetch(`/api/admin/room-wizard/${roomId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "publish", payload, expectedVersion }),
  });
  if (!response.ok) await parseError(response);
  return response.json() as Promise<WizardSaveResult>;
}
