/**
 * Авторизация: автономный локальный режим (GitHub Pages / файл) и серверный API
 * Cloudflare Pages Functions, если в js/config.js указан apiBase.
 */
async function readAuthError(response, fallback) {
  try {
    const data = await response.json();
    if (data && data.message) return data.message;
  } catch (e) {}
  return fallback;
}

const Auth = {
  apiBase: (window.EGE_CONFIG && window.EGE_CONFIG.apiBase)
    ? String(window.EGE_CONFIG.apiBase).replace(/\/+$/, "")
    : null,

  isLocal() {
    return !this.apiBase;
  },

  async login(name, surname, password) {
    if (Auth.isLocal()) {
      const n = (name || "").trim() || "Ученик";
      const s = (surname || "").trim();
      const fullName = (n + " " + s).trim();
      localStorage.setItem("token", "local");
      localStorage.setItem("role", "student");
      localStorage.setItem("userName", fullName);
      return { token: "local", role: "student", name: fullName };
    }

    const response = await fetch(Auth.apiBase + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, surname, password })
    });
    if (response.ok) {
      const data = await response.json();
      const fullName = (data.name ? String(data.name) : (name + " " + surname)).trim();
      const role = data.role === "admin" ? "admin" : "student";
      localStorage.setItem("token", data.token);
      localStorage.setItem("role", role);
      localStorage.setItem("userName", fullName);
      return { ...data, role, name: fullName };
    }
    throw new Error(await readAuthError(response, "Ошибка входа"));
  },

  async register(name, surname, password) {
    if (Auth.isLocal()) {
      await Auth.login(name, surname, password);
      return true;
    }
    const response = await fetch(Auth.apiBase + "/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, surname, password })
    });
    if (!response.ok) {
      throw new Error(await readAuthError(response, "Ошибка регистрации"));
    }
    return true;
  },

  async refreshSession() {
    if (Auth.isLocal() || !Auth.getToken()) return Auth.getRole();
    try {
      const res = await fetch(Auth.apiBase + "/me", {
        headers: { "Authorization": "Bearer " + Auth.getToken() },
        cache: "no-store"
      });
      if (res.ok) {
        const data = await res.json();
        const role = data.role === "admin" ? "admin" : "student";
        localStorage.setItem("role", role);
        if (data.name) localStorage.setItem("userName", String(data.name).trim());
        return role;
      }
      if (res.status === 401) {
        localStorage.removeItem("token");
        localStorage.removeItem("role");
        return "student";
      }
    } catch (e) {}
    return Auth.getRole();
  },

  getToken: () => localStorage.getItem("token"),
  getRole: () => (!Auth.isLocal() && localStorage.getItem("role") === "admin" ? "admin" : "student"),

  logout: () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    window.location.reload();
  }
};
window.Auth = Auth;
