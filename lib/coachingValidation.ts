import { parsePhoneNumberFromString } from "libphonenumber-js/max";
export function normalizeNZPhone(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40 || !/^[+\d\s().-]+$/.test(value)) return null;
  const input = value.trim().replace(/^0064/, "+64");
  try {
    const phone = parsePhoneNumberFromString(input, "NZ");
    return phone?.country === "NZ" && phone.isValid() ? phone.number : null;
  } catch { return null; }
}
export function validCoachingEmail(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const email = value.trim();
  if (email.length > 254 || /[\s\r\n]/.test(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every(label => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label)) && /^[a-zA-Z]{2,63}$/.test(labels[labels.length - 1]);
}
export function validateCoachingFields(body: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const player = typeof body.player === "string" ? body.player.trim().replace(/\s+/g, " ") : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = normalizeNZPhone(body.phone);
  if (player.length < 2 || player.length > 100 || !/^[\p{L}\p{M}][\p{L}\p{M} .'’\-]*$/u.test(player)) errors.player = "Enter the player’s name (2–100 characters, letters, spaces, apostrophes or hyphens).";
  if (!validCoachingEmail(body.email)) errors.email = "Enter a valid email address, for example parent@example.co.nz.";
  if (!phone) errors.phone = "Enter a valid New Zealand phone number, for example 021 123 4567 or +64 21 123 4567.";
  if (!["Beginner", "Junior", "Intermediate"].includes(String(body.group))) errors.group = "Select a coaching group.";
  if (!["stripe", "bank_transfer"].includes(String(body.method))) errors.method = "Select card payment or bank transfer.";
  return { errors, values: { player, email, phone: phone || "", group: body.group as string, method: body.method as string } };
}
