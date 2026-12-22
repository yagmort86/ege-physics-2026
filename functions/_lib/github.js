import { ApiError } from "./http.js";

const API = "https://api.github.com";

function cfg(env) {
  const token = env.GITHUB_DATA_TOKEN;
  if (!token) throw new ApiError(500, "Хранилище не настроено");
  return {
    token,
    repo: env.GITHUB_DATA_REPO || "yagmort86/ege-physics-2026-data",
    branch: env.GITHUB_DATA_BRANCH || "main"
  };
}

async function gh(env, method, path, body) {
  const { token } = cfg(env);
  return fetch(API + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "User-Agent": "ege-physics-2026",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

function toBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64Utf8(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function readJsonFile(env, path) {
  const { repo, branch } = cfg(env);
  const res = await gh(env, "GET", "/repos/" + repo + "/contents/" + path + "?ref=" + encodeURIComponent(branch));
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(502, "Ошибка чтения хранилища (" + res.status + ")");
  const data = await res.json();
  return { sha: data.sha, data: JSON.parse(fromBase64Utf8(data.content || "")) };
}

export async function updateJsonFile(env, path, message, mutate) {
  const { repo, branch } = cfg(env);
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await readJsonFile(env, path);
    const state = existing ? existing.data : {};
    const outcome = await mutate(state);
    if (outcome && outcome.write === false) return outcome.value;
    const body = {
      message,
      content: toBase64Utf8(JSON.stringify(state, null, 2)),
      branch
    };
    if (existing && existing.sha) body.sha = existing.sha;
    const res = await gh(env, "PUT", "/repos/" + repo + "/contents/" + path, body);
    if (res.ok) return outcome && "value" in outcome ? outcome.value : undefined;
    if ((res.status === 409 || res.status === 422) && attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
      continue;
    }
    throw new ApiError(502, "Ошибка записи в хранилище (" + res.status + ")");
  }
  throw new ApiError(409, "Не удалось сохранить данные, попробуйте ещё раз");
}
