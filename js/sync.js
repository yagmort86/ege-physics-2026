/**
 * Очередь синхронизации прогресса.
 * Офлайн: ответы складываются в очередь в localStorage.
 * При следующем сеансе/подключении к сети очередь отправляется на сервер
 * (если задан EGE_CONFIG.apiBase) либо фиксируется локально.
 */
(function () {
  const QUEUE_KEY = "ege_phys_sync_queue_v1";
  const LAST_SYNC_KEY = "ege_phys_last_sync_v1";

  function readQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function writeQueue(q) {
    if (q.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    else localStorage.removeItem(QUEUE_KEY);
  }

  function getApiBase() {
    const c = window.EGE_CONFIG || {};
    return c.apiBase ? String(c.apiBase).replace(/\/+$/, "") : null;
  }

  function registerBackgroundSync() {
    try {
      if ("serviceWorker" in navigator && "SyncManager" in window) {
        navigator.serviceWorker.ready
          .then((reg) => reg.sync.register("ege-sync"))
          .catch(() => {});
      }
    } catch (e) {}
  }

  function getStatus() {
    const q = readQueue();
    const online = navigator.onLine !== false;
    const api = getApiBase();
    let last = null;
    try {
      last = JSON.parse(localStorage.getItem(LAST_SYNC_KEY) || "null");
    } catch (e) {}

    if (!online) {
      return {
        state: "offline",
        pending: q.length,
        label: q.length ? "📴 Офлайн · в очереди: " + q.length : "📴 Офлайн · сохранено локально"
      };
    }
    if (EgeSync._busy) {
      return { state: "syncing", pending: q.length, label: "⟳ Синхронизация…" };
    }
    if (q.length) {
      return { state: "pending", pending: q.length, label: "⏳ Ожидает синхронизации: " + q.length };
    }
    return {
      state: "ok",
      pending: 0,
      last,
      label: api ? "✓ Синхронизировано" : "✓ Сохранено локально"
    };
  }

  function emit() {
    const status = getStatus();
    window.dispatchEvent(new CustomEvent("ege-sync-change", { detail: status }));
    const ind = document.getElementById("sync-indicator");
    if (ind) {
      ind.textContent = status.label;
      ind.className = "sync-indicator is-" + status.state;
      ind.title = status.last && status.last.at
        ? "Последняя синхронизация: " + new Date(status.last.at).toLocaleString("ru-RU")
        : "Статус синхронизации";
    }
    const stats = document.getElementById("user-menu-stats");
    if (stats) {
      let text = status.label;
      if (status.last && status.last.at) {
        text += " · " + new Date(status.last.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
      }
      stats.textContent = text;
    }
  }

  const EgeSync = {
    _busy: false,

    getQueue: readQueue,

    getStatus,

    enqueue(item) {
      const q = readQueue().filter((x) => x.task_id !== item.task_id);
      q.push({ ...item, queued_at: Date.now() });
      writeQueue(q);
      emit();
      return EgeSync.flush();
    },

    async flush() {
      const q = readQueue();
      if (!q.length) {
        emit();
        return true;
      }
      if (navigator.onLine === false) {
        registerBackgroundSync();
        emit();
        return false;
      }

      const api = getApiBase();
      if (!api) {
        // Локальный режим: данные уже в localStorage, отмечаем синхронизацию сеанса.
        localStorage.setItem(LAST_SYNC_KEY, JSON.stringify({ at: Date.now(), count: q.length, mode: "local" }));
        writeQueue([]);
        emit();
        return true;
      }

      if (EgeSync._busy) return false;
      EgeSync._busy = true;
      emit();
      try {
        const headers = { "Content-Type": "application/json" };
        const token = localStorage.getItem("token");
        if (token) headers.Authorization = "Bearer " + token;
        const payload = q.map(({ subject_id, task_id, answer, is_correct }) => ({
          subject_id, task_id, answer, is_correct
        }));
        const res = await fetch(api + "/sync", {
          method: "POST",
          headers,
          body: JSON.stringify({ progress: payload })
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const sent = new Set(q.map((i) => i.task_id + "|" + i.queued_at));
        const remaining = readQueue().filter((i) => !sent.has(i.task_id + "|" + i.queued_at));
        writeQueue(remaining);
        localStorage.setItem(LAST_SYNC_KEY, JSON.stringify({ at: Date.now(), count: q.length, mode: "remote" }));
        EgeSync._busy = false;
        emit();
        if (remaining.length) setTimeout(() => EgeSync.flush(), 0);
        return true;
      } catch (e) {
        EgeSync._busy = false;
        registerBackgroundSync();
        emit();
        return false;
      }
    },

    init() {
      window.addEventListener("online", () => {
        emit();
        EgeSync.flush();
      });
      window.addEventListener("offline", emit);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") EgeSync.flush();
      });
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("message", (e) => {
          if (e.data && e.data.type === "FLUSH_SYNC") EgeSync.flush();
        });
      }
      emit();
      if (navigator.onLine !== false) EgeSync.flush();
    }
  };

  window.EgeSync = EgeSync;
})();
