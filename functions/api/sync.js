import { errorResponse, json } from "../_lib/http.js";
import { getBearer, verifyToken } from "../_lib/auth.js";
import { updateJsonFile } from "../_lib/github.js";

export async function onRequestPost({ request, env }) {
  try {
    const payload = await verifyToken(getBearer(request), env.JWT_SECRET);
    const userId = payload ? Number(payload.sub) : 0;
    if (!Number.isInteger(userId) || userId <= 0) {
      return json({ message: "Требуется вход" }, 401);
    }
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return json({ message: "Некорректный запрос" }, 400);
    }
    if (!body || !Array.isArray(body.progress)) {
      return json({ message: "Поле progress должно быть массивом" }, 400);
    }
    if (body.progress.length > 1000) {
      return json({ message: "Слишком много записей за один раз" }, 400);
    }

    const items = [];
    for (const raw of body.progress) {
      if (!raw || typeof raw !== "object") continue;
      const taskId = typeof raw.task_id === "string" ? raw.task_id.trim() : "";
      if (!taskId || taskId.length > 100) continue;
      if (taskId === "__proto__" || taskId === "constructor" || taskId === "prototype") continue;
      items.push({
        subject_id: typeof raw.subject_id === "string" && raw.subject_id ? raw.subject_id.slice(0, 50) : "physics",
        task_id: taskId,
        answer: raw.answer == null ? "" : String(raw.answer).slice(0, 255),
        is_correct: raw.is_correct === true || raw.is_correct === "true" || raw.is_correct === 1
      });
    }

    let count = 0;
    if (items.length) {
      count = await updateJsonFile(env, "progress/" + userId + ".json", "Sync progress for user " + userId, (state) => {
        let saved = 0;
        const now = new Date().toISOString();
        for (const item of items) {
          state[item.task_id] = { ...item, updated_at: now };
          saved++;
        }
        return { value: saved };
      });
    }
    return json({ message: "Progress synced", count });
  } catch (error) {
    return errorResponse(error);
  }
}
