/** Shared by the browser checks and the server. 4 MB keeps a request under Vercel's 4.5 MB body limit. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';
export const DOCUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png';
