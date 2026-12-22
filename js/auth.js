/**
 * Авторизация: локальный режим для статического хостинга (GitHub Pages)
 * и удалённый Flask API, если в js/config.js указан apiBase.
 */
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
      localStorage.setItem("role", "admin");
      localStorage.setItem("userName", fullName);
      return { token: "local", role: "admin", name: fullName };
    }

    const response = await fetch(Auth.apiBase + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, surname, password })
    });
    if (response.ok) {
      const data = await response.json();
      const fullName = (data.name + " " + data.surname).trim();
      localStorage.setItem("token", data.token);
      localStorage.setItem("role", data.role);
      localStorage.setItem("userName", fullName);
      return { ...data, name: fullName };
    }
    throw new Error("Ошибка входа");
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
    return response.ok;
  },

  getToken: () => localStorage.getItem("token"),
  getRole: () => localStorage.getItem("role"),

  logout: () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    window.location.reload();
  }
};
window.Auth = Auth;
