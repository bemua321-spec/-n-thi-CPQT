const CACHE_NAME = "cpqt-10-ngay-v18";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./pixel-bg.js",
  "./motion-engine.js",
  "./app.js",
  "./manifest.webmanifest",
  "./data/study_pack.js",
  "./data/study_extras.js",
  "./assets/apple-touch-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/fig-1.png",
  "./assets/fig-2.png",
  "./assets/fig-3.png",
  "./assets/fig-4.png",
  "./assets/fig-5.png"
];

function isImageAsset(url) {
  return url.pathname.includes("/assets/") || /\.(png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname);
}

function cacheFirst(request) {
  return caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response && response.status === 200 && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    });
  });
}

function networkFirst(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      caches.match(request).then((cached) => {
        if (!settled && cached) {
          settled = true;
          resolve(cached);
        }
      });
    }, timeoutMs);

    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        if (response && response.ok) {
          if (response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          if (!settled) {
            settled = true;
            resolve(response);
          }
          return;
        }
        caches.match(request).then((cached) => {
          if (!settled) {
            settled = true;
            resolve(cached || response);
          }
        });
      })
      .catch((err) => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        caches.match(request).then((cached) => {
          if (cached) resolve(cached);
          else if (request.mode === "navigate") {
            caches.match("./index.html").then((idx) => (idx ? resolve(idx) : reject(err)));
          } else {
            reject(err);
          }
        });
      });
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  if (isImageAsset(reqUrl)) {
    event.respondWith(cacheFirst(event.request));
  } else {
    event.respondWith(networkFirst(event.request, 3500));
  }
});
