export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export function errorResponse(error) {
  if (error instanceof ApiError) {
    return json({ message: error.message }, error.status);
  }
  console.error(error);
  return json({ message: "Внутренняя ошибка сервера" }, 500);
}
