// Input validation shared by API routes and forms. Pure functions, no I/O,
// so they can be unit tested without Supabase or the backend running.

export const ALLOWED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".mkv", ".webm", ".avi"] as const;

// Matches the backend default. Raise both together if you change it.
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

export const PROJECT_NAME_MAX = 80;
export const MIN_EMAIL_LENGTH = 5;
export const MIN_PASSWORD_LENGTH = 8;

export type Validation = { ok: true } | { ok: false; error: string };

export function validateVideoFile(file: { name: string; size: number }): Validation {
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!(ALLOWED_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file type. Use one of: ${ALLOWED_VIDEO_EXTENSIONS.join(", ")}`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: "The file is empty." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "File is larger than the 2 GB limit." };
  }
  return { ok: true };
}

export function validateProjectName(raw: string): Validation {
  const name = raw.trim();
  if (name.length === 0) return { ok: false, error: "Give the project a name." };
  if (name.length > PROJECT_NAME_MAX) {
    return { ok: false, error: `Name must be ${PROJECT_NAME_MAX} characters or fewer.` };
  }
  return { ok: true };
}

export function validateCredentials(email: string, password: string): Validation {
  if (!email.includes("@") || email.length < MIN_EMAIL_LENGTH) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  return { ok: true };
}

// URL import is validated, but not enabled yet. Only public https links pass
// the format check, and the caller must never download from platforms that
// forbid it. Anything else is rejected with a clear reason.
export function validateImportUrl(raw: string): Validation {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "That is not a valid URL." };
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: "Only https:// links are accepted." };
  }
  return {
    ok: false,
    error: "Direct URL import is not enabled yet. Upload the video file instead.",
  };
}
