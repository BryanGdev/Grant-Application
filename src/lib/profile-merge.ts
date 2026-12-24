export const PROFILE_UPDATE_EVENT = "goodgrant:profile-update";

// The user explicitly supplied a URL, so extracted values replace existing ones; fields the site did not yield are kept.
export function mergeProfileUpdate<T extends Record<string, unknown>>(base: T, update: Record<string, unknown>): T {
  const next: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(update)) {
    if (Array.isArray(value)) {
      if (value.length) next[key] = [...new Set(value)];
    } else if (typeof value === "string" && value.trim()) {
      next[key] = value;
    }
  }
  return next as T;
}
