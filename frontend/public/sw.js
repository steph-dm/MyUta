// Service worker: app shell caching and the Web Share Target.
// API calls (/graphql, /export) are never cached.
const CACHE = "myuta-shell-v3";
const SHARE_CACHE = "myuta-share"; // images received from the Share menu, picked up by the app
const MAX_SHARE_BYTES = 10 * 1024 * 1024; // align with server config.MaxUploadBytes (10 MiB)
const SHELL = ["/", "/index.html", "/favicon.svg", "/manifest.json", "/theme-init.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * Share target (manifest.json "share_target"): Android posts the shared image here as
 * multipart/form-data. The image is kept in a cache under a random id and the app is
 * opened on the takes page with ?share=<id>, where it is attached to the "Log a take"
 * dialog. Only the first image is used.
 */
const openTakes = (share) =>
  Response.redirect(new URL(`/reviews?share=${share}`, self.location.origin).href, 303);

async function receiveShare(request) {
  try {
    const form = await request.formData();
    let file;
    for (const candidate of form.getAll("image")) {
      if (!(candidate instanceof Blob) || candidate.size === 0) continue;
      if (candidate.size > MAX_SHARE_BYTES) return openTakes("tooLarge");
      if (candidate.type.startsWith("image/")) {
        file = candidate;
        break;
      }
      // Some platforms omit HEIC's MIME type on a multipart navigation.
      // Inspect the same ISO BMFF signature as src/lib/heic.ts before accepting.
      if (!candidate.type || candidate.type === "application/octet-stream") {
        const bytes = new Uint8Array(await candidate.slice(0, 12).arrayBuffer());
        if (
          /^ftyp(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/.test(
            String.fromCharCode(...bytes.slice(4)),
          )
        ) {
          file = new File([candidate], candidate.name || "shared.heic", { type: "image/heic" });
          break;
        }
      }
    }
    if (!file) return openTakes("none");
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const cache = await caches.open(SHARE_CACHE);
    for (const key of await cache.keys()) {
      const stored = await cache.match(key);
      const at = Number(stored?.headers.get("X-Shared-At"));
      if (!Number.isFinite(at) || at > Date.now() || Date.now() - at > 3600000)
        await cache.delete(key);
    }
    await cache.put(
      `/__share/${id}`,
      new Response(file, {
        headers: {
          "Content-Type": file.type,
          "X-File-Name": encodeURIComponent(file.name || "shared-image"),
          "X-Shared-At": String(Date.now()),
        },
      }),
    );
    return openTakes(id);
  } catch {
    return openTakes("error");
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(receiveShare(event.request));
    return;
  }

  if (event.request.method !== "GET") return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/graphql") ||
    url.pathname.startsWith("/export")
  )
    return;

  // Hashed assets never change: cache first.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(event.request).then(
        (hit) =>
          hit ||
          fetch(event.request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches
                .open(CACHE)
                .then((c) => c.put(event.request, copy))
                .catch(() => undefined);
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: network first, cached shell when offline.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match("/index.html").then((hit) => hit || new Response("Offline", { status: 503 })),
      ),
    );
  }
});
