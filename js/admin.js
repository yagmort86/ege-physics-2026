/**
 * Панель администратора: активность учеников (время, разделы, ответы, вопросы ИИ).
 * Данные отдаёт /api/admin (доступ только для роли admin).
 */
(function () {
  let loading = false;

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtDuration(raw) {
    const total = Math.max(0, Math.round(Number(raw) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + " ч " + m + " мин";
    if (m > 0) return m + " мин " + s + " с";
    return s + " с";
  }

  function fmtWhen(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  function fmtShort(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  function statsOf(student) {
    const answers = Array.isArray(student.answers) ? student.answers : [];
    const correct = answers.filter(function (a) { return a.is_correct; }).length;
    const partial = answers.filter(function (a) { return !a.is_correct && a.is_partial; }).length;
    const wrong = answers.length - correct - partial;
    const tutor = Array.isArray(student.tutor) ? student.tutor : [];
    return { answers: answers, correct: correct, partial: partial, wrong: wrong, tutor: tutor };
  }

  function renderStudent(student) {
    const st = statsOf(student);
    const sections = Array.isArray(student.sections) ? student.sections : [];
    let html = "";
    html += '<div class="admin-summary-grid">';
    html += '<div class="stat-card"><div class="stat-val admin-stat-text">' + esc(fmtDuration(student.time_total_sec)) + '</div><div class="stat-lbl">Время за работой</div></div>';
    html += '<div class="stat-card"><div class="stat-val admin-stat-text">' + esc(fmtWhen(student.last_active_at)) + '</div><div class="stat-lbl">Последняя активность</div></div>';
    html += '<div class="stat-card"><div class="stat-val admin-stat-text">' + esc(st.correct + " / " + st.answers.length) + '</div><div class="stat-lbl">Верно / ответов' + (st.wrong || st.partial ? " (ошибок " + st.wrong + (st.partial ? ", частично " + st.partial : "") + ")" : "") + '</div></div>';
    html += '<div class="stat-card"><div class="stat-val admin-stat-text">' + esc(String(st.tutor.length)) + '</div><div class="stat-lbl">Вопросов ИИ</div></div>';
    html += '</div>';

    html += '<h4 class="admin-block-title">Посещённые разделы и время</h4>';
    if (!sections.length) {
      html += '<div class="admin-empty-note">Пока нет данных о посещённых разделах.</div>';
    } else {
      html += '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Раздел / темы</th><th>Время</th><th>Заходов</th><th>Была активность</th></tr></thead><tbody>';
      sections.forEach(function (sec) {
        const topics = Array.isArray(sec.topics) ? sec.topics.slice(0, 12) : [];
        let titleCell = '<div class="admin-section-name">' + esc(sec.name) + '</div>';
        if (topics.length) {
          titleCell += '<div class="admin-topics">' + topics.map(function (t) {
            return '<span class="admin-topic-chip">' + esc(t.name) + (t.visits > 1 ? " ×" + t.visits : "") + '</span>';
          }).join(" ") + '</div>';
        }
        html += '<tr><td>' + titleCell + '</td><td>' + esc(fmtDuration(sec.seconds)) + '</td><td>' + esc(String(sec.visits || 0)) + '</td><td>' + esc(fmtShort(sec.last_at)) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '<h4 class="admin-block-title">Ответы на задания (' + st.answers.length + ')</h4>';
    if (!st.answers.length) {
      html += '<div class="admin-empty-note">Заданий пока не решал.</div>';
    } else {
      html += '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Задание</th><th>Раздел / тема</th><th>Ответ</th><th>Результат</th><th>Попыток</th><th>Когда</th></tr></thead><tbody>';
      st.answers.forEach(function (a) {
        let badge = '<span class="admin-badge admin-badge-ok">✓ Верно</span>';
        if (!a.is_correct && a.is_partial) badge = '<span class="admin-badge admin-badge-partial">~ Частично</span>';
        else if (!a.is_correct) badge = '<span class="admin-badge admin-badge-fail">✕ Неверно</span>';
        const place = (a.section || "Без раздела") + (a.topic ? " — " + a.topic : "");
        html += '<tr><td>стр. ' + esc(String(a.page)) + ' · ' + esc(a.task_id) + '</td><td>' + esc(place) + '</td><td>' + esc(a.answer || "—") + '</td><td>' + badge + '</td><td>' + esc(String(a.attempts || 0)) + (a.wrong_count ? ' <span class="admin-wrong-count">ошибок: ' + esc(String(a.wrong_count)) + '</span>' : "") + '</td><td>' + esc(fmtShort(a.updated_at)) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }

    html += '<h4 class="admin-block-title">Вопросы ИИ-репетитору (' + st.tutor.length + ')</h4>';
    if (!st.tutor.length) {
      html += '<div class="admin-empty-note">Вопросов репетитору пока не задавал.</div>';
    } else {
      html += '<div class="admin-tutor-list">';
      st.tutor.forEach(function (q) {
        const place = "стр. " + q.page + (q.section ? " · " + q.section : "") + (q.topic ? " — " + q.topic : "");
        html += '<div class="admin-tutor-item"><div class="admin-tutor-q">' + esc(q.question) + '</div><div class="admin-tutor-meta">' + esc(fmtShort(q.at)) + ' · ' + esc(place) + ' · ' + (q.answer_ok ? "ответ получен" : "ошибка ответа") + '</div></div>';
      });
      html += '</div>';
    }
    return html;
  }

  function render(data) {
    const content = document.getElementById("admin-content");
    const meta = document.getElementById("admin-meta");
    if (!content) return;
    const students = data && Array.isArray(data.students) ? data.students : [];
    if (!students.length) {
      if (meta) meta.textContent = "Зарегистрированных учеников пока нет";
      content.innerHTML = '<div class="admin-empty">Ученики появятся здесь после регистрации (роль student).</div>';
      return;
    }
    if (meta) meta.textContent = "Учеников: " + students.length + " · данные обновляются при синхронизации";
    let html = "";
    students.forEach(function (s, idx) {
      const st = statsOf(s);
      html += '<details class="admin-student"' + (idx === 0 ? " open" : "") + '>';
      html += '<summary class="admin-student-summary">';
      html += '<span class="admin-student-name">' + esc((s.name + " " + s.surname).trim() || "Ученик") + '</span>';
      html += '<span class="admin-student-meta">⏱ ' + esc(fmtDuration(s.time_total_sec)) + ' · ✓ ' + esc(st.correct + "/" + st.answers.length) + ' · 🤖 ' + esc(String(st.tutor.length)) + ' · ' + esc(fmtWhen(s.last_active_at)) + '</span>';
      html += '</summary>';
      html += '<div class="admin-student-body">' + renderStudent(s) + '</div>';
      html += '</details>';
    });
    content.innerHTML = html;
  }

  async function loadAdmin() {
    if (loading) return;
    const content = document.getElementById("admin-content");
    if (!window.Auth || !Auth.apiBase) return;
    const token = Auth.getToken();
    if (!token) return;
    loading = true;
    if (content) content.innerHTML = '<div class="admin-empty">Загрузка данных…</div>';
    try {
      const res = await fetch(Auth.apiBase + "/admin", {
        headers: { "Authorization": "Bearer " + token }
      });
      let data = null;
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) {
        if (content) content.innerHTML = '<div class="admin-empty">' + esc(data && data.message ? data.message : "Не удалось загрузить данные.") + '</div>';
        return;
      }
      render(data);
    } catch (e) {
      if (content) content.innerHTML = '<div class="admin-empty">Нет соединения с сервером. Попробуйте позже.</div>';
    } finally {
      loading = false;
    }
  }

  function init() {
    const btn = document.getElementById("btn-admin");
    const modal = document.getElementById("modal-admin");
    if (!btn || !modal) return;
    const closeBtn = document.getElementById("btn-close-admin-modal");
    const refreshBtn = document.getElementById("btn-admin-refresh");

    function close() {
      modal.style.display = "none";
    }

    btn.addEventListener("click", function () {
      modal.style.display = "flex";
      loadAdmin();
    });
    if (closeBtn) closeBtn.addEventListener("click", close);
    if (refreshBtn) refreshBtn.addEventListener("click", function () { loadAdmin(); });
    modal.addEventListener("click", function (e) {
      if (e.target === modal) close();
    });
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && modal.style.display === "flex") close();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
