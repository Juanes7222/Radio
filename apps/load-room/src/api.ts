export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = document.querySelector<HTMLMetaElement>('meta[name="load-room-token"]')?.content ?? "";
  const headers = new Headers(options.headers);
  headers.set("x-load-room-token", token);
  const response = await fetch(`/api/${path}`, { ...options, headers });
  if (!response.ok) {
    const body = await response.json() as { error?: string };
    throw new Error(body.error ?? "No se pudo conectar con la sala de carga.");
  }
  return response.json() as Promise<T>;
}

export function errorMessage(error: unknown): string {
  return error instanceof TypeError ? "No se pudo conectar con la sala local." : (error as Error).message;
}
