/**
 * PWA: регистрация service worker и офлайн-загрузка всех страниц пособия.
 */
(function () {
  const PAGES_CACHE = "ege-pages-v1";
  const TOTAL_PAGES = 488;

  function pageUrl(num) {
    return new URL("pages/" + String(num).padStart(4, "0") + ".webp", window.location.href).href;
  }

  const OfflineManager = {
    supported: "serviceWorker" in navigator && "caches" in window,
    downloading: false,

    async getCachedCount() {
      if (!("caches" in window)) return 0;
      try {
        const cache = await caches.open(PAGES_CACHE);
        const keys = await cache.keys();
        const found = new Set();
        keys.forEach((req) => {
          const m = String(req.url).match(/\/pages\/(\d{4})\.webp$/);
          if (m) found.add(m[1]);
        });
        return found.size;
      } catch (e) {
        return 0;
      }
    },

    async cacheAll(onProgress) {
      if (!("caches" in window)) throw new Error("Кэш браузера недоступен");
      if (OfflineManager.downloading) return;
      OfflineManager.downloading = true;
      try {
        const cache = await caches.open(PAGES_CACHE);
        const missing = [];
        for (let i = 1; i <= TOTAL_PAGES; i++) {
          const url = pageUrl(i);
          const hit = await cache.match(url);
          if (!hit) missing.push(url);
        }
        const total = missing.length;
        let done = 0;
        let failed = 0;
        if (onProgress) onProgress(0, total);
        let next = 0;
        async function worker() {
          while (next < missing.length) {
            const url = missing[next++];
            try {
              const res = await fetch(url);
              if (res.ok) await cache.put(url, res.clone());
              else failed++;
            } catch (e) {
              failed++;
            }
            done++;
            if (onProgress) onProgress(done, total);
          }
        }
        await Promise.all([worker(), worker(), worker(), worker()]);
        return { downloaded: total - failed, failed, total };
      } finally {
        OfflineManager.downloading = false;
      }
    }
  };

  window.OfflineManager = OfflineManager;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((e) => {
        console.warn("SW registration failed:", e);
      });
    });
  }

  function initOfflineUI() {
    const statusEl = document.getElementById("offline-status-text");
    const btn = document.getElementById("btn-download-all");
    const wrap = document.getElementById("offline-progress-wrap");
    const bar = document.getElementById("offline-progress-bar");
    if (!statusEl || !btn) return;

    async function refreshStatus() {
      if (!OfflineManager.supported) {
        statusEl.textContent = "Офлайн-режим недоступен: откройте сайт по HTTPS (GitHub Pages) или на localhost в современном браузере.";
        btn.disabled = true;
        return;
      }
      const cached = await OfflineManager.getCachedCount();
      statusEl.textContent = "Сохранено для офлайна: " + cached + " из " + TOTAL_PAGES + " страниц.";
    }

    btn.addEventListener("click", async () => {
      if (OfflineManager.downloading) return;
      if (!OfflineManager.supported) {
        alert("Ваш браузер не поддерживает офлайн-кэш. Откройте сайт по HTTPS в Chrome/Safari/Edge.");
        return;
      }
      if ("caches" in window) {
        const cached = await OfflineManager.getCachedCount();
        if (cached >= TOTAL_PAGES) {
          statusEl.textContent = "Все " + TOTAL_PAGES + " страниц уже сохранены — пособие работает без интернета.";
          return;
        }
      }
      btn.disabled = true;
      const originalText = btn.textContent;
      btn.textContent = "⏳ Загружаем страницы…";
      wrap.style.display = "block";
      bar.style.width = "0%";
      try {
        const res = await OfflineManager.cacheAll((done, total) => {
          const pct = total > 0 ? Math.round((done / total) * 100) : 100;
          bar.style.width = pct + "%";
          statusEl.textContent = "Загрузка для офлайна: " + done + " из " + total + " новых страниц (" + pct + "%)…";
        });
        await refreshStatus();
        if (res && res.failed) {
          statusEl.textContent += " Не удалось загрузить: " + res.failed + ". Проверьте интернет и попробуйте ещё раз.";
        }
      } catch (e) {
        statusEl.textContent = "Ошибка загрузки: " + (e && e.message ? e.message : e);
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    });

    const shareBtn = document.getElementById("btn-share-wifi");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        refreshStatus();
      });
    }
    refreshStatus();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initOfflineUI);
  } else {
    initOfflineUI();
  }
})();
