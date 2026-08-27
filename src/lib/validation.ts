import { z } from "zod";

/**
 * Turns a ZodError into a single readable string for the `error` field of an
 * API response. Never send `error.flatten()` (or any object) directly as
 * `error` — the frontend's ApiError treats `error` as display text, and
 * String(someObject) renders as the literal "[object Object]".
 */
export function zodErrorMessage(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request.";
  const path = first.path.length ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

export const createTableSchema = z.object({
  code: z.string().min(1).max(10),
  maxCap: z.number().int().min(1).max(20),
  minCap: z.number().int().min(1).optional(),
  zone: z.string().min(1).optional(),
  x: z.number(),
  y: z.number(),
  width: z.number().min(60).optional(),
  height: z.number().min(60).optional(),
  rotation: z.number().int().min(0).max(359).optional(),
  shape: z.enum(["rect", "round"]).optional(),
  movable: z.boolean().optional(),
});

export const patchTableSchema = z.object({
  code: z.string().min(1).max(10).optional(),
  minCap: z.number().int().min(1).optional(),
  maxCap: z.number().int().min(1).max(20).optional(),
  zone: z.string().min(1).optional(),
  movable: z.boolean().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().min(60).optional(),
  height: z.number().min(60).optional(),
  rotation: z.number().int().min(0).max(359).optional(),
  shape: z.enum(["rect", "round"]).optional(),
});

export const createComboSchema = z.object({
  name: z.string().min(1).max(40),
  effectiveCap: z.number().int().min(1).max(40),
  setupMinutes: z.number().int().min(0).max(60).optional(),
  tableIds: z.array(z.string()).min(2),
});

export const joinWaitlistSchema = z.object({
  name: z.string().trim().min(1).max(60),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
  size: z.number().int().min(1).max(30),
  preference: z.enum(["Any", "Indoor", "Patio"]).optional().nullable(),
  note: z.string().max(200).optional().nullable(),
});

export const recoverLinkSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
});

export const seatPartySchema = z.object({
  unitKind: z.enum(["table", "combo"]),
  unitId: z.string().min(1),
});

export const pinSchema = z.object({
  pin: z.string().min(1),
});
