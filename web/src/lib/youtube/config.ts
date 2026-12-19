// Server-side check that the Google/YouTube keys exist, without throwing.
export function isYoutubeConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_YOUTUBE_REDIRECT_URI &&
      process.env.TOKEN_ENCRYPTION_KEY,
  );
}
