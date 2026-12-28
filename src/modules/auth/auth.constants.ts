export const ADMIN_SESSION_COOKIE = 'lo_admin_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_CACHE_TTL_SECONDS = 300; // 5 minutes
export const MAX_USER_AGENT_LENGTH = 512;

export function sessionCacheKey(tokenHash: string): string {
  return `admin:sess:${tokenHash}`;
}
