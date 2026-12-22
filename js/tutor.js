/**
 * ИИ-репетитор по текущей теме (Cloudflare Pages Functions /api/tutor).
 * В локальном режиме без API кнопка скрыта.
 */
(function () {
  const MAX_HISTORY = 8;
  let messages = [];
  let contextKey = "";
  let busy = false;

  function els() {
    return {
      btn: document.getElementById("btn-tutor"),
      modal: document.getElementById("modal-tutor"),
      close: document.getElementById("btn-close-tutor-modal"),
      messages: document.getElementById("tutor-messages"),
      form: document.getElementById("tutor-form"),
      input: document.getElementById("tutor-input"),
      send: document.getElementById("tutor-send"),
      topic: document.getElementById("tutor-topic-label")
    };
  }

  function currentContext() {
    const raw = typeof window.EgeGetTutorContext === "function" ? window.EgeGetTutorContext() : null;
    return {
      page: raw && Number.isInteger(raw.page) ? raw.page : 1,
      section: raw && raw.section ? String(raw.section) : "",
      topic: raw && raw.topic ? String(raw.topic) : "Физика"
    };
  }

  function render(ui) {
    ui.messages.innerHTML = "";
    messages.forEach((msg) => {
      const div = document.createElement("div");
      div.className = "tutor-msg tutor-msg-" + (msg.isError ? "error" : msg.role);
      div.textContent = msg.content;
      ui.messages.appendChild(div);
    });
    ui.messages.scrollTop = ui.messages.scrollHeight;
  }

  function append(ui, role, content, isError = false) {
    messages.push({ role, content, isError });
    render(ui);
  }

  function syncContext(ui) {
    const ctx = currentContext();
    const key = ctx.page + "|" + ctx.section + "|" + ctx.topic;
    ui.topic.textContent = "Тема: " + ctx.topic + (ctx.page ? " (стр. " + ctx.page + ")" : "");
    if (key === contextKey) return ctx;
    contextKey = key;
    messages = [
      {
        role: "assistant",
        content:
          "Здравствуйте! Я помогу разобраться в теме «" + ctx.topic +
          "». Задайте вопрос по этой теме — отвечаю только по физике в рамках пособия и не выдаю готовые ответы к заданиям."
      }
    ];
    render(ui);
    return ctx;
  }

  function setBusy(ui, value) {
    busy = value;
    ui.send.disabled = value;
    ui.send.textContent = value ? "…" : "Отправить";
  }

  function closeModal(ui) {
    ui.modal.style.display = "none";
  }

  function init() {
    const ui = els();
    if (!ui.btn || !ui.modal) return;
    if (!window.Auth || !Auth.apiBase || Auth.isLocal()) {
      ui.btn.style.display = "none";
      return;
    }

    ui.btn.addEventListener("click", () => {
      syncContext(ui);
      ui.modal.style.display = "flex";
      setTimeout(() => ui.input.focus(), 50);
    });
    ui.close.addEventListener("click", () => closeModal(ui));
    ui.modal.addEventListener("click", (e) => {
      if (e.target === ui.modal) closeModal(ui);
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ui.modal.style.display === "flex") closeModal(ui);
    });
    ui.input.addEventListener("input", () => {
      ui.input.style.height = "auto";
      ui.input.style.height = Math.min(ui.input.scrollHeight, 120) + "px";
    });
    ui.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        ui.form.requestSubmit();
      }
    });
    ui.form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const question = ui.input.value.trim();
      if (!question) return;
      const ctx = syncContext(ui);
      ui.input.value = "";
      ui.input.style.height = "auto";
      append(ui, "user", question);

      if (navigator.onLine === false) {
        append(ui, "assistant", "Нет подключения к интернету. ИИ-репетитор работает онлайн.", true);
        return;
      }
      const token = Auth.getToken();
      if (!token) {
        append(ui, "assistant", "Нужно войти в аккаунт, чтобы пользоваться репетитором.", true);
        return;
      }
      setBusy(ui, true);
      try {
        const apiMessages = messages
          .filter((m) => !m.isError)
          .map((m) => ({ role: m.role, content: m.content }))
          .slice(-MAX_HISTORY);
        const res = await fetch(Auth.apiBase.replace(/\/+$/, "") + "/tutor", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify({ messages: apiMessages, context: ctx })
        });
        let data = null;
        try {
          data = await res.json();
        } catch (err) {}
        if (!res.ok) {
          if (res.status === 401) throw new Error("Сессия истекла — войдите заново.");
          throw new Error(data && data.message ? data.message : "Репетитор временно недоступен.");
        }
        const answer = data && typeof data.answer === "string" ? data.answer.trim() : "";
        if (!answer) throw new Error("Пустой ответ. Попробуйте ещё раз.");
        append(ui, "assistant", answer);
      } catch (err) {
        const msg = err && err.message ? err.message : "Не удалось получить ответ.";
        append(ui, "assistant", /fetch|network|failed/i.test(msg) ? "Нет соединения с сервером. Попробуйте позже." : msg, true);
      } finally {
        setBusy(ui, false);
        ui.input.focus();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
