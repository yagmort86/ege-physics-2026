import { ApiError, errorResponse, json } from "../_lib/http.js";
import { hashPassword } from "../_lib/auth.js";
import { updateJsonFile } from "../_lib/github.js";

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
    if (!name || !surname) return json({ message: "Введите имя и фамилию" }, 400);
    if (password.length < 4) return json({ message: "Пароль должен быть не короче 4 символов" }, 400);
    if (name.length > 50 || surname.length > 50 || password.length > 100) {
      return json({ message: "Слишком длинные данные" }, 400);
    }

    const passwordHash = await hashPassword(password);
    const user = await updateJsonFile(env, "users.json", "Register user", (state) => {
      const users = Array.isArray(state.users) ? state.users : [];
      const duplicate = users.some((u) =>
        String(u.name || "").toLowerCase() === name.toLowerCase() &&
        String(u.surname || "").toLowerCase() === surname.toLowerCase()
      );
      if (duplicate) throw new ApiError(409, "Пользователь с такими именем и фамилией уже зарегистрирован");
      const maxId = users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0);
      const id = Number(state.nextId) > maxId ? Number(state.nextId) : maxId + 1;
      const created = {
        id,
        name,
        surname,
        password_hash: passwordHash,
        role: "student",
        is_approved: true,
        created_at: new Date().toISOString()
      };
      state.users = [...users, created];
      state.nextId = id + 1;
      return { value: created };
    });
    return json({ message: "Пользователь зарегистрирован", id: user.id }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
