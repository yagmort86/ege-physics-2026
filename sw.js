/**
 * Service Worker: офлайн-доступ к приложению и страницам пособия.
 * Оболочка (HTML/CSS/JS) — network-first с фолбэком на кэш.
 * Страницы pages/*.webp — cache-first с докачкой в кэш.
 */
const SHELL_CACHE = "ege-shell-v4";
const PAGES_CACHE = "ege-pages-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/config.js",
  "./js/auth.js",
  "./js/toc-data.js",
  "./js/answers-data.js",
  "./js/viewer.js",
  "./js/tasks.js",
  "./js/sync.js",
  "./js/pwa.js",
  "./js/analytics.js",
  "./js/app.js",
  "./js/tutor.js",
  "./js/admin.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("ege-shell-") && key !== SHELL_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "ege-sync") {
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: "FLUSH_SYNC" }));
      })
    );
  }
});

function isPageAsset(url) {
  return /\/pages\/\d{4}\.webp$/.test(url.pathname);
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function networkFirst(req, fallbackKey) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    if (req.mode === "navigate" && res && res.ok) {
      cache.put("./index.html", res.clone());
    }
    return res;
  } catch (e) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (fallbackKey) {
      const fb = await cache.match(fallbackKey);
      if (fb) return fb;
    }
    return new Response("Офлайн-режим: страница ещё не сохранена.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isPageAsset(url)) {
    event.respondWith(cacheFirst(req, PAGES_CACHE));
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, "./index.html"));
    return;
  }
  event.respondWith(networkFirst(req));
});
