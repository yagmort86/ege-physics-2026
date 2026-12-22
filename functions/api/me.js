import { errorResponse, json } from "../_lib/http.js";
import { getBearer, verifyToken } from "../_lib/auth.js";
import { readJsonFile } from "../_lib/github.js";

export async function onRequestGet({ request, env }) {
  try {
    const payload = await verifyToken(getBearer(request), env.JWT_SECRET);
    if (!payload) return json({ message: "Требуется вход" }, 401);
    const stored = await readJsonFile(env, "users.json");
    const users = stored && stored.data && Array.isArray(stored.data.users) ? stored.data.users : [];
    const user = users.find((u) => Number(u.id) === Number(payload.sub));
    if (!user || user.is_approved === false) {
      return json({ message: "Аккаунт не найден" }, 401);
    }
    return json({
      role: user.role === "admin" ? "admin" : "student",
      name: (String(user.name || "") + " " + String(user.surname || "")).trim()
    });
  } catch (error) {
    return errorResponse(error);
  }
}
