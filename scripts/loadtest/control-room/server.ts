import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createReportReader, reportIndex } from "./reports.ts";
import { createRunner, RunConflict } from "./runner.ts";
import { loadSettings, prepareSettings, saveSettings, settingsResponse } from "./settings.ts";

const HOST = "127.0.0.1";
const TOKEN_MARKER = "__LOAD_ROOM_SESSION_TOKEN__";
const mimeTypes: Record<string, string> = {
  css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
  woff: "font/woff", woff2: "font/woff2",
};

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  if (request.headers["content-type"] !== "application/json") throw new Error("Envía los parámetros en formato JSON.");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > 4096) {
      request.resume();
      throw new Error("Los parámetros exceden el tamaño permitido.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Los parámetros no contienen JSON válido.");
  }
}

interface ServerOptions {
  dist: string;
  reports: string;
  settings: string;
  port?: number;
  runner?: Parameters<typeof createRunner>[0];
}

export async function startControlRoom(options: ServerOptions) {
  const token = randomBytes(32).toString("hex");
  const template = await readFile(join(options.dist, "index.html"), "utf8");
  if (!template.includes(TOKEN_MARKER)) throw new Error("El HTML de la sala de carga no contiene el marcador de sesión.");
  const readReport = createReportReader(options.reports);
  const runner = createRunner(options.runner);
  let host = "";

  const server = createServer({ requestTimeout: 10_000, headersTimeout: 10_000 }, (request, response) => {
    void handle(request, response).catch(() => {
      if (!response.headersSent) json(response, 500, { error: "No se pudo leer o guardar el archivo local." });
      else response.destroy();
    });
  });
  server.on("close", runner.close);

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    if (request.headers.host !== host || (request.headers.origin && request.headers.origin !== `http://${host}`)) {
      return json(response, 403, { error: "Abre la sala desde su dirección local." });
    }

    const url = new URL(request.url ?? "/", `http://${host}`);
    if (url.pathname.startsWith("/api/") && request.headers["x-load-room-token"] !== token) {
      return json(response, 401, { error: "Recarga la sala para recuperar la sesión local." });
    }
    if (request.method === "GET" && url.pathname === "/api/settings") {
      return json(response, 200, await loadSettings(options.settings));
    }
    if (request.method === "GET" && url.pathname === "/api/run") {
      return json(response, 200, runner.state());
    }
    if (request.method === "POST" && url.pathname === "/api/run") {
      try {
        const { settings, args } = prepareSettings(await readJson(request));
        return json(response, 202, runner.start(settings, args));
      } catch (error) {
        return json(response, error instanceof RunConflict ? 409 : 400, { error: (error as Error).message });
      }
    }
    if (request.method === "POST" && url.pathname === "/api/stop") {
      try {
        const body = await readJson(request) as { id?: unknown } | null;
        if (typeof body?.id !== "string") throw new Error("Selecciona la prueba que quieres detener.");
        return json(response, 202, runner.stop(body.id));
      } catch (error) {
        return json(response, error instanceof RunConflict ? 409 : 400, { error: (error as Error).message });
      }
    }
    if (request.method === "POST" && url.pathname === "/api/settings") {
      let result;
      try {
        result = settingsResponse(await readJson(request));
      } catch (error) {
        return json(response, 400, { error: (error as Error).message });
      }
      await saveSettings(options.settings, result.settings);
      return json(response, 200, result);
    }
    if (request.method === "GET" && url.pathname === "/api/reports") {
      return json(response, 200, await reportIndex(options.reports));
    }
    if (request.method === "GET" && url.pathname === "/api/report") {
      const { reports, collectors } = await reportIndex(options.reports);
      const report = reports.find(({ name }) => name === url.searchParams.get("name"));
      const collector = url.searchParams.get("collector") ?? undefined;
      if (!report || (collector !== undefined && !collectors.includes(collector))) {
        return json(response, 404, { error: "El reporte o el CSV ya no está en reports/." });
      }
      return json(response, 200, await readReport(report, collector));
    }
    if (request.method === "GET" && url.pathname === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(template.replace(TOKEN_MARKER, token));
      return;
    }
    const asset = /^\/assets\/([\w.-]+\.(js|css|woff2?))$/.exec(url.pathname);
    if (request.method === "GET" && asset) {
      const content = await readFile(join(options.dist, "assets", asset[1])).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (content) {
        response.writeHead(200, { "Content-Type": mimeTypes[asset[2]] });
        response.end(content);
        return;
      }
    }
    json(response, 404, { error: "Ruta no disponible." });
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, HOST, () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("No se pudo abrir el puerto local."));
      host = `${HOST}:${address.port}`;
      server.removeListener("error", reject);
      resolve();
    });
  });
  return { url: `http://${host}`, server };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url, server } = await startControlRoom({
    dist: "apps/load-room/dist",
    reports: "reports",
    settings: "scripts/loadtest/control-room/settings.json",
    port: 4316,
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
  console.log(`Sala de carga: ${url}`);
}
