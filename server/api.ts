import express from "express";
import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
class TransportRequest extends NextRequest {
  constructor(private readonly transportUrl: URL, init: ConstructorParameters<typeof NextRequest>[1]) { super(transportUrl, init); }
  override get url() { return this.transportUrl?.href ?? super.url; }
}
async function routeFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => entry.isDirectory() ? routeFiles(join(directory, entry.name)) : Promise.resolve(entry.name === "route.ts" ? [join(directory, entry.name)] : [])))).flat();
}

// Express owns HTTP transport; web-standard handlers retain one shared set of
// authentication, permission, transaction and business rules for both runtimes.
export async function createApiRouter(root: string) {
  const router = express.Router({ caseSensitive: true });
  router.use(express.raw({ type: () => true, limit: "6mb" }));
  const files = await routeFiles(root);
  files.sort((a, b) => (a.match(/\[/g)?.length ?? 0) - (b.match(/\[/g)?.length ?? 0));
  for (const file of files) {
    const path = "/" + relative(root, file).split(sep).slice(0, -1).map((part) => part.replace(/^\[(.+)\]$/, ":$1")).join("/");
    const handlers = await import(pathToFileURL(file).href) as Record<string, Handler>;
    router.all(path, async (request, response) => {
      const handler = handlers[request.method] ?? (request.method === "HEAD" ? handlers.GET : undefined);
      if (!handler) { response.setHeader("Allow", Object.keys(handlers).filter((method) => /^[A-Z]+$/.test(method)).join(", ")); response.status(405).json({ error: "Méthode non autorisée." }); return; }
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      const origin = `${request.protocol}://${request.get("host")}`;
      const params = Object.fromEntries(Object.entries(request.params).map(([name, value]) => [name, String(value)]));
      const body = !["GET", "HEAD"].includes(request.method) && Buffer.isBuffer(request.body) && request.body.length ? new Uint8Array(request.body) : undefined;
      const result = await handler(new TransportRequest(new URL(request.originalUrl, origin), { method: request.method, headers, body }), { params: Promise.resolve(params) });
      response.status(result.status);
      result.headers.forEach((value, name) => { if (name !== "set-cookie") response.setHeader(name, value); });
      const cookies = result.headers.getSetCookie();
      if (cookies.length) response.setHeader("Set-Cookie", cookies);
      response.end(request.method === "HEAD" ? undefined : Buffer.from(await result.arrayBuffer()));
    });
  }
  router.use((_request, response) => { response.status(404).json({ error: "Route introuvable." }); });
  router.use((error: Error & { status?: number }, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    if (response.headersSent) { _next(error); return; }
    console.error("HTTP request failed:", error.message);
    response.status(error.status === 413 ? 413 : 500).json({ error: error.status === 413 ? "Fichier trop volumineux." : "Erreur interne du serveur." });
  });
  return router;
}
