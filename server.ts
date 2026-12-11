import "dotenv/config";
import express from "express";
import next from "next";
import { resolve } from "node:path";

async function start() {
  const development = process.env.NODE_ENV !== "production";
  Object.assign(process.env, { NODE_ENV: development ? "development" : "production" });
  const hostname = process.env.HOSTNAME_BIND || "127.0.0.1";
  const port = Number(process.env.PORT || 3000);
  const frontend = next({ dev: development, hostname, port });
  await frontend.prepare();
  const { createApiRouter } = await import("./server/api");
  const app = express();
  app.disable("x-powered-by");
  // Behind a reverse proxy (Dokploy/Traefik) TLS ends at the proxy, so the
  // public https scheme only arrives in X-Forwarded-Proto. Trust it from local
  // and private-network proxies only, so origin checks see the real address.
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  app.use("/api", await createApiRouter(resolve("src/app/api")));
  app.use((request, response) => frontend.getRequestHandler()(request, response));
  const server = app.listen(port, hostname, () => console.log(`Express API + Next.js frontend ready at http://${hostname}:${port}`));
  // Browsers may resolve localhost to IPv6; serve both loopback families.
  const ipv6 = hostname === "127.0.0.1" ? app.listen(port, "::1") : null;
  ipv6?.on("error", (error: NodeJS.ErrnoException) => {
    if (!["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code ?? "")) throw error;
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => {
    ipv6?.close();
    server.close(() => { void frontend.close().then(() => process.exit(0)); });
  });
}
void start().catch((error) => { console.error(error); process.exitCode = 1; });
