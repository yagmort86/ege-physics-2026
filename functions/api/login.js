import { errorResponse, json } from "../_lib/http.js";
import { readJsonFile } from "../_lib/github.js";
import { signToken, verifyPassword } from "../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  try {
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return json({ message: "Некорректный запрос" }, 400);
    }
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const surname = typeof body.surname === "string" ? body.surname.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!name || !surname || !password) return json({ message: "Введите имя, фамилию и пароль" }, 400);

    const stored = await readJsonFile(env, "users.json");
    const users = stored && Array.isArray(stored.data.users) ? stored.data.users : [];
    const user = users.find((u) =>
      String(u.name || "").toLowerCase() === name.toLowerCase() &&
      String(u.surname || "").toLowerCase() === surname.toLowerCase()
    );
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!valid) return json({ message: "Неверный логин или пароль" }, 401);
    if (user.is_approved === false) return json({ message: "Аккаунт не подтверждён" }, 403);

    const token = await signToken(user, env.JWT_SECRET);
    return json({
      token,
      role: user.role === "admin" ? "admin" : "student",
      name: (String(user.name || "") + " " + String(user.surname || "")).trim()
    });
  } catch (error) {
    return errorResponse(error);
  }
}
