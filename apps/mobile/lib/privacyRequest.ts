import { BACKEND_URL } from '@/constants/api';

export async function privacyRequest(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    return await fetch(`${BACKEND_URL}/api${path}`, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}
