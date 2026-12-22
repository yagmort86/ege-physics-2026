import { updateJsonFile } from "./github.js";

export function cleanText(value, maxLength) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").trim().slice(0, maxLength)
    : "";
}

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function ensureState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) state = {};
  if (!state.created_at) state.created_at = new Date().toISOString();
  if (!Number.isFinite(Number(state.time_total_sec))) state.time_total_sec = 0;
  if (!state.sections || typeof state.sections !== "object" || Array.isArray(state.sections)) state.sections = {};
  if (!state.answers || typeof state.answers !== "object" || Array.isArray(state.answers)) state.answers = {};
  if (!Array.isArray(state.tutor)) state.tutor = [];
  return state;
}

function ensureSection(state, name) {
  const key = cleanText(name, 120) || "Без раздела";
  let section = state.sections[key];
  if (!section || typeof section !== "object") {
    section = { visits: 0, seconds: 0, last_at: null, topics: {} };
    state.sections[key] = section;
  }
  section.visits = Number(section.visits) || 0;
  section.seconds = Number(section.seconds) || 0;
  if (!section.topics || typeof section.topics !== "object" || Array.isArray(section.topics)) section.topics = {};
  return section;
}

function updateActivity(env, userId, message, mutate) {
  return updateJsonFile(env, "activity/" + userId + ".json", message, (state) => {
    const s = ensureState(state);
    mutate(s);
    return { value: true };
  });
}

export async function applyTrack(env, userId, body) {
  const now = new Date().toISOString();
  const nowMs = Date.now();
  await updateActivity(env, userId, "Track activity user " + userId, (s) => {
    let addedTime = 0;
    let active = false;

    const time = body.time && typeof body.time === "object" ? body.time : null;
    const totalSec = time ? Math.min(Math.max(Number(time.seconds) || 0, 0), 600) : 0;
    if (totalSec > 0) {
      addedTime = totalSec;
      active = true;
      let remaining = totalSec;
      const bySection = time.bySection && typeof time.bySection === "object" ? time.bySection : {};
      for (const [rawName, rawVal] of Object.entries(bySection).slice(0, 50)) {
        if (remaining <= 0.01) break;
        const val = Math.min(Math.max(Number(rawVal) || 0, 0), remaining);
        if (val <= 0) continue;
        const section = ensureSection(s, rawName);
        section.seconds = round1(section.seconds + val);
        section.last_at = now;
        remaining -= val;
      }
      if (remaining > 0.01) {
        const section = ensureSection(s, "Без раздела");
        section.seconds = round1(section.seconds + remaining);
        section.last_at = now;
      }
    }

    if (Array.isArray(body.visits)) {
      for (const raw of body.visits.slice(-200)) {
        if (!raw || typeof raw !== "object") continue;
        const section = ensureSection(s, raw.section);
        section.visits += 1;
        section.last_at = now;
        const topic = cleanText(raw.topic, 160);
        if (topic) {
          const prev = section.topics[topic] || { visits: 0, last_at: null };
          section.topics[topic] = { visits: (Number(prev.visits) || 0) + 1, last_at: now };
          const topicKeys = Object.keys(section.topics);
          if (topicKeys.length > 200) delete section.topics[topicKeys[0]];
        }
        active = true;
      }
    }

    if (Array.isArray(body.answers)) {
      for (const raw of body.answers.slice(-200)) {
        if (!raw || typeof raw !== "object") continue;
        const taskId = cleanText(raw.task_id, 100);
        if (!taskId || taskId === "__proto__" || taskId === "constructor" || taskId === "prototype") continue;
        const atMs = Number.isFinite(Number(raw.at)) ? Number(raw.at) : nowMs;
        const prev = s.answers[taskId];
        if (prev && Number(prev.last_at_ms) >= atMs) continue;
        const correct = raw.is_correct === true;
        const partial = raw.is_partial === true;
        s.answers[taskId] = {
          task_id: taskId,
          page: clampInt(raw.page, 1, 488, 1),
          section: cleanText(raw.section, 120),
          topic: cleanText(raw.topic, 160),
          answer: cleanText(String(raw.answer == null ? "" : raw.answer), 255),
          is_correct: correct,
          is_partial: partial,
          attempts: (prev ? Number(prev.attempts) || 0 : 0) + 1,
          wrong_count: (prev ? Number(prev.wrong_count) || 0 : 0) + (correct ? 0 : 1),
          last_at_ms: atMs,
          updated_at: new Date(atMs).toISOString()
        };
        active = true;
      }
    }

    if (active) {
      s.time_total_sec = round1((Number(s.time_total_sec) || 0) + addedTime);
      s.last_active_at = now;
    }
  });
}

export async function recordTutorQuestion(env, userId, entry) {
  const now = new Date().toISOString();
  await updateActivity(env, userId, "Tutor question user " + userId, (s) => {
    s.tutor.push({
      question: cleanText(entry.question, 1000),
      page: clampInt(entry.page, 1, 488, 1),
      section: cleanText(entry.section, 120),
      topic: cleanText(entry.topic, 160),
      answer_ok: entry.answer_ok === true,
      at: now
    });
    if (s.tutor.length > 300) s.tutor = s.tutor.slice(-300);
    s.last_active_at = now;
  });
}

export function serializeActivity(user, state) {
  const s = ensureState(state || {});
  const sections = Object.entries(s.sections).map(([name, raw]) => {
    const topics = raw && raw.topics && typeof raw.topics === "object" ? raw.topics : {};
    return {
      name,
      visits: Number(raw && raw.visits) || 0,
      seconds: round1(raw && raw.seconds),
      last_at: (raw && raw.last_at) || null,
      topics: Object.entries(topics)
        .map(([topic, val]) => ({
          name: topic,
          visits: Number(val && val.visits) || 0,
          last_at: (val && val.last_at) || null
        }))
        .sort((a, b) => b.visits - a.visits)
    };
  }).sort((a, b) => (b.seconds - a.seconds) || (b.visits - a.visits));

  const answers = Object.values(s.answers)
    .filter((a) => a && typeof a === "object")
    .map((a) => ({
      task_id: String(a.task_id || ""),
      page: clampInt(a.page, 1, 488, 1),
      section: cleanText(a.section, 120),
      topic: cleanText(a.topic, 160),
      answer: cleanText(a.answer, 255),
      is_correct: a.is_correct === true,
      is_partial: a.is_partial === true,
      attempts: Number(a.attempts) || 0,
      wrong_count: Number(a.wrong_count) || 0,
      updated_at: a.updated_at || null
    }))
    .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));

  const tutor = s.tutor
    .filter((t) => t && typeof t === "object")
    .map((t) => ({
      question: cleanText(t.question, 1000),
      page: clampInt(t.page, 1, 488, 1),
      section: cleanText(t.section, 120),
      topic: cleanText(t.topic, 160),
      answer_ok: t.answer_ok === true,
      at: t.at || null
    }))
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));

  return {
    id: user.id,
    name: user.name || "",
    surname: user.surname || "",
    role: user.role === "admin" ? "admin" : "student",
    created_at: user.created_at || null,
    last_active_at: s.last_active_at || null,
    time_total_sec: round1(s.time_total_sec),
    sections,
    answers,
    tutor
  };
}
