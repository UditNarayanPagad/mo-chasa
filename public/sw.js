const version = "mo-vBUILD";
const images = [
  "/crops.webp",
  "/fields.webp",
  "/harvest.webp",
  "/paddy.webp",
  "/hills.svg",
  "/field.svg",
  "/icon.png",
  "/small.png",
  "/manifest.webmanifest",
  "/towns.json",
  "/odisha.json",
  "/weather.webp",
  "/supplies.webp",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const r = await fetch("/", { cache: "reload" });
      if (!r.ok) throw Error("Shell unavailable");
      const assets = Array.from(
        (await r.clone().text()).matchAll(/"(\/assets\/[^"]+)"/g),
        (m) => m[1],
      );
      if (!assets.length) throw Error("No bundle");
      const cache = await caches.open(version);
      await cache.addAll([...images, ...assets, ...self.fontFiles]);
      await cache.put("/", r);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (/^mo-v[a-f0-9]+$/.test(key) && key !== version)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if (url.pathname === "/")
    e.respondWith(fetch(e.request).catch(() => caches.match("/")));
  else if (images.includes(url.pathname) || url.pathname.startsWith("/assets/"))
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request)),
    );
});
