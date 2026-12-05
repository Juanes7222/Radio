import { ALLOWED_IMAGE_MIMES, ALLOWED_VIDEO_MIMES } from "./media.config";

/**
 * Validates image mime type against allowed list.
 */
export function isAllowedImageMime(mimeType: string): boolean {
  return (ALLOWED_IMAGE_MIMES as readonly string[]).includes(mimeType);
}

export function isAllowedVideoMime(mimeType: string): boolean {
  return ALLOWED_VIDEO_MIMES.has(mimeType);
}
