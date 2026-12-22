import { errorResponse, json } from "../_lib/http.js";
import { getBearer, verifyToken } from "../_lib/auth.js";
import { applyTrack } from "../_lib/activity.js";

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
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ message: "Некорректный запрос" }, 400);
    }
    await applyTrack(env, userId, body);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
