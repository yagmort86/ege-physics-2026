/**
 * Конфигурация приложения.
 * На Cloudflare Pages используется серверный API (/api): аккаунты и прогресс
 * синхронизируются через Pages Functions.
 * На GitHub Pages (и локально) API нет — автономный режим: вход и прогресс
 * хранятся в браузере, очередь синхронизации фиксируется локально.
 */
(function () {
  var host = (window.location && window.location.hostname) || "";
  var isCloudflarePages = host === "ege-physics-2026.pages.dev" || /\.pages\.dev$/.test(host);
  window.EGE_CONFIG = {
    apiBase: isCloudflarePages ? "/api" : null
  };
})();
