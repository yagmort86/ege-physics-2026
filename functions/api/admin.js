import { errorResponse, json } from "../_lib/http.js";
import { getBearer, verifyToken } from "../_lib/auth.js";
import { readJsonFile } from "../_lib/github.js";
import { serializeActivity } from "../_lib/activity.js";

export async function onRequestGet({ request, env }) {
  try {
    const payload = await verifyToken(getBearer(request), env.JWT_SECRET);
    if (!payload) return json({ message: "Требуется вход" }, 401);

    const stored = await readJsonFile(env, "users.json");
    const users = stored && stored.data && Array.isArray(stored.data.users) ? stored.data.users : [];
    const me = users.find((u) => Number(u.id) === Number(payload.sub));
    if (!me || me.role !== "admin" || me.is_approved === false) {
      return json({ message: "Доступ только для администратора" }, 403);
    }

    const students = users.filter((u) => u && u.role !== "admin" && u.is_approved !== false);
    const result = await Promise.all(
      students.map(async (user) => {
        const activity = await readJsonFile(env, "activity/" + Number(user.id) + ".json");
        return serializeActivity(user, activity ? activity.data : {});
      })
    );
    result.sort((a, b) => String(a.name + " " + a.surname).localeCompare(String(b.name + " " + b.surname), "ru"));
    return json({ students: result });
  } catch (error) {
    return errorResponse(error);
  }
}
