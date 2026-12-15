import { createHash } from "node:crypto";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

function filesIn(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...filesIn(full));
    else found.push(full);
  }
  return found;
}

function slamWitnessServiceWorker() {
  return {
    name: "slam-witness-service-worker",
    apply: "build" as const,
    closeBundle() {
      const dist = path.resolve("dist");
      const urls = filesIn(dist)
        .map((file) => `/${path.relative(dist, file).split(path.sep).join("/")}`)
        .filter((url) => url !== "/sw.js");
      if (!urls.includes("/")) urls.unshift("/");
      const unique = [...new Set(urls)];
      const hash = createHash("sha256").update(unique.join("\n")).digest("hex").slice(0, 12);
      const source = `const CACHE = "slam-witness-${hash}";
const PRECACHE = ${JSON.stringify(unique)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === "/sw.js") return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === "navigate") {
      try {
        const fresh = await fetch(request);
        if (fresh.ok && fresh.type === "basic") {
          await cache.put("/", fresh.clone());
          await cache.put("/index.html", fresh.clone());
        }
        return fresh;
      } catch {
        const cached = (await cache.match(request)) || (await cache.match("/index.html")) || (await cache.match("/"));
        return cached || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
      }
    }

    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const fresh = await fetch(request);
      if (fresh.ok && fresh.type === "basic") await cache.put(request, fresh.clone());
      return fresh;
    } catch {
      return cached || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
    }
  })());
});
`;
      writeFileSync(path.join(dist, "sw.js"), source);
    },
  };
}

export default defineConfig({
  plugins: [react(), slamWitnessServiceWorker()],
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173 },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
