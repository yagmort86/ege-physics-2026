/**
 * Сбор активности ученика для панели администратора:
 * время в работе по разделам, посещённые разделы/темы, ответы на задания.
 * Данные копятся локально и отправляются на /api/track (порциями, в т.ч. офлайн-очередь).
 */
(function () {
  const QUEUE_KEY = "ege_phys_activity_queue_v1";
  const HEARTBEAT_MS = 15000;
  const MAX_VISITS = 150;
  const MAX_ANSWERS = 100;

  const state = {
    started: false,
    timer: null,
    flushing: false,
    lastTick: 0,
    currentPage: 1,
    currentSection: "Без раздела",
    currentTopic: "",
    lastVisitId: null,
    lastVisitAt: 0
  };

  function emptyQueue() {
    return { timeBySection: {}, visits: [], answers: [] };
  }

  function readQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      if (!raw) return emptyQueue();
      const q = JSON.parse(raw);
      if (!q || typeof q !== "object") return emptyQueue();
      return {
        timeBySection: q.timeBySection && typeof q.timeBySection === "object" && !Array.isArray(q.timeBySection) ? q.timeBySection : {},
        visits: Array.isArray(q.visits) ? q.visits : [],
        answers: Array.isArray(q.answers) ? q.answers : []
      };
    } catch (e) {
      return emptyQueue();
    }
  }

  let pending = readQueue();

  function persist() {
    try {
      const has = Object.keys(pending.timeBySection).length || pending.visits.length || pending.answers.length;
      if (has) localStorage.setItem(QUEUE_KEY, JSON.stringify(pending));
      else localStorage.removeItem(QUEUE_KEY);
    } catch (e) {}
  }

  function apiBase() {
    const c = window.EGE_CONFIG || {};
    return c.apiBase ? String(c.apiBase).replace(/\/+$/, "") : null;
  }

  function uid() {
    return Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function trim() {
    if (pending.visits.length > MAX_VISITS) pending.visits = pending.visits.slice(-MAX_VISITS);
    if (pending.answers.length > MAX_ANSWERS) pending.answers = pending.answers.slice(-MAX_ANSWERS);
  }

  function accrueTime() {
    if (!state.started) return;
    const now = Date.now();
    const elapsed = (now - state.lastTick) / 1000;
    state.lastTick = now;
    if (elapsed <= 0.01) return;
    const sec = Math.min(elapsed, 60);
    const section = state.currentSection || "Без раздела";
    pending.timeBySection[section] = (Number(pending.timeBySection[section]) || 0) + sec;
  }

  async function flush() {
    if (!state.started || state.flushing) return false;
    accrueTime();
    trim();
    const q = JSON.parse(JSON.stringify(pending));
    const seconds = Object.values(q.timeBySection).reduce((sum, v) => sum + (Number(v) || 0), 0);
    const has = seconds > 0.01 || q.visits.length || q.answers.length;
    if (!has) {
      persist();
      return true;
    }
    if (navigator.onLine === false) {
      persist();
      return false;
    }
    const api = apiBase();
    const token = localStorage.getItem("token");
    if (!api || !token || token === "local") {
      persist();
      return false;
    }
    state.flushing = true;
    try {
      const bodyStr = JSON.stringify({
        time: { seconds, bySection: q.timeBySection },
        visits: q.visits,
        answers: q.answers.map(function (a) {
          return {
            task_id: a.task_id,
            page: a.page,
            section: a.section,
            topic: a.topic,
            answer: a.answer,
            is_correct: a.is_correct,
            is_partial: a.is_partial,
            at: a.at
          };
        })
      });
      const res = await fetch(api + "/track", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: bodyStr,
        keepalive: bodyStr.length < 60000
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      for (const key of Object.keys(q.timeBySection)) {
        if (pending.timeBySection[key] != null) {
          pending.timeBySection[key] -= q.timeBySection[key];
          if (pending.timeBySection[key] <= 0.01) delete pending.timeBySection[key];
        }
      }
      const sentVisits = new Set(q.visits.map(function (v) { return v.id; }));
      pending.visits = pending.visits.filter(function (v) { return !sentVisits.has(v.id); });
      const sentAnswers = new Set(q.answers.map(function (a) { return a.key; }));
      pending.answers = pending.answers.filter(function (a) { return !sentAnswers.has(a.key); });
      persist();
      return true;
    } catch (e) {
      persist();
      return false;
    } finally {
      state.flushing = false;
    }
  }

  function init() {
    if (state.started) return;
    const api = apiBase();
    const token = localStorage.getItem("token");
    if (!api || !token || token === "local") return;
    state.started = true;
    state.lastTick = Date.now();
    state.timer = setInterval(function () {
      if (document.visibilityState === "visible") {
        accrueTime();
        flush();
      }
    }, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        accrueTime();
        state.lastTick = Date.now();
        flush();
      } else {
        state.lastTick = Date.now();
      }
    });
    window.addEventListener("pagehide", function () {
      if (document.visibilityState !== "hidden") accrueTime();
      flush();
    });
    window.addEventListener("online", function () { flush(); });
    flush();
  }

  function trackPage(page, context) {
    if (!state.started) return;
    const now = Date.now();
    accrueTime();
    state.lastTick = now;
    const p = parseInt(page, 10) || 1;
    const section = (context && context.section) || "Без раздела";
    const topic = (context && context.topic) || "";
    state.currentPage = p;
    state.currentSection = section;
    state.currentTopic = topic;
    const last = pending.visits[pending.visits.length - 1];
    if (last && last.id === state.lastVisitId && now - state.lastVisitAt < 600) {
      last.page = p;
      last.section = section;
      last.topic = topic;
    } else {
      const id = uid();
      pending.visits.push({ id: id, page: p, section: section, topic: topic, at: now });
      state.lastVisitId = id;
    }
    state.lastVisitAt = now;
    trim();
    persist();
  }

  function trackAnswer(item) {
    if (!state.started || !item) return;
    pending.answers.push({
      key: uid(),
      task_id: String(item.task_id || "").slice(0, 100),
      page: parseInt(item.page, 10) || state.currentPage || 1,
      section: String(item.section || state.currentSection || "Без раздела").slice(0, 120),
      topic: String(item.topic || state.currentTopic || "").slice(0, 160),
      answer: String(item.answer == null ? "" : item.answer).slice(0, 255),
      is_correct: item.is_correct === true,
      is_partial: item.is_partial === true,
      at: Date.now()
    });
    trim();
    persist();
  }

  window.EgeAnalytics = {
    init: init,
    trackPage: trackPage,
    trackAnswer: trackAnswer,
    flush: flush,
    getQueue: function () { return JSON.parse(JSON.stringify(pending)); }
  };
})();
