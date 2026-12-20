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

// YouTube limits: title 100 characters, description 5000 bytes.
export const YT_TITLE_MAX = 100;
export const YT_DESCRIPTION_MAX = 5000;
export const YT_PRIVACY = ["private", "unlisted", "public"] as const;
export type YoutubePrivacy = (typeof YT_PRIVACY)[number];

export function validateYoutubeMeta(input: {
  title: string;
  description: string;
  privacy: string;
  confirmed: boolean;
}): Validation {
  if (!input.confirmed) {
    return { ok: false, error: "Confirm that you want to upload this clip to YouTube." };
  }
  const title = input.title.trim();
  if (title.length === 0) return { ok: false, error: "Give the video a title." };
  if (title.length > YT_TITLE_MAX) {
    return { ok: false, error: `Title must be ${YT_TITLE_MAX} characters or fewer.` };
  }
  if (new TextEncoder().encode(input.description).length > YT_DESCRIPTION_MAX) {
    return { ok: false, error: `Description must be ${YT_DESCRIPTION_MAX} bytes or fewer.` };
  }
  if (!(YT_PRIVACY as readonly string[]).includes(input.privacy)) {
    return { ok: false, error: "Choose private, unlisted or public." };
  }
  return { ok: true };
}

export const PROCESSING_TEMPLATES = ["classic", "neon", "boxed", "minimal"] as const;
export const MAX_CLIP_LENGTH_SECONDS = 120;

export type ProcessingOptions = {
  min_seconds: number;
  max_seconds: number;
  max_clips: number;
  template: (typeof PROCESSING_TEMPLATES)[number];
  highlight: boolean;
};

export const DEFAULT_PROCESSING: ProcessingOptions = {
  min_seconds: 15,
  max_seconds: 60,
  max_clips: 3,
  template: "classic",
  highlight: true,
};

// Accepts values from a form (strings) or JSON (numbers/booleans) and checks ranges.
export function parseProcessingOptions(input: Record<string, unknown>): { ok: true; value: ProcessingOptions } | { ok: false; error: string } {
  const pick = (key: string, fallback: number) => {
    const raw = input[key];
    return raw === undefined || raw === null || raw === "" ? fallback : Number(raw);
  };
  const min = pick("min_seconds", DEFAULT_PROCESSING.min_seconds);
  const max = pick("max_seconds", DEFAULT_PROCESSING.max_seconds);
  const clips = pick("max_clips", DEFAULT_PROCESSING.max_clips);
  const template = String(input.template ?? DEFAULT_PROCESSING.template);
  const highlightRaw = input.highlight;
  const highlight = highlightRaw === undefined || highlightRaw === "" ? true : highlightRaw === true || highlightRaw === "true" || highlightRaw === "on";

  if (![min, max, clips].every(Number.isInteger)) return { ok: false, error: "Clip settings must be whole numbers." };
  if (min < 5 || max > MAX_CLIP_LENGTH_SECONDS || min > max) {
    return { ok: false, error: `Clip length must be between 5 and ${MAX_CLIP_LENGTH_SECONDS} seconds, with min not above max.` };
  }
  if (clips < 1 || clips > 10) return { ok: false, error: "Choose between 1 and 10 clips." };
  if (!(PROCESSING_TEMPLATES as readonly string[]).includes(template)) {
    return { ok: false, error: "Choose a valid caption style." };
  }
  return {
    ok: true,
    value: { min_seconds: min, max_seconds: max, max_clips: clips, template: template as ProcessingOptions["template"], highlight },
  };
}
