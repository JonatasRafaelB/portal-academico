// Consistent JSON response helpers for the REST API. Success responses use
// `{ ok: true, data }` and errors use `{ ok: false, error }`. User-facing
// messages are in Brazilian Portuguese (pt-BR).
export function ok(data?: unknown, status = 200): Response {
  return Response.json(
    data === undefined ? { ok: true } : { ok: true, data },
    { status }
  );
}

export function created(data?: unknown): Response {
  return ok(data, 201);
}

// Success response for paginated list endpoints. `data` stays an array (so the
// UI and existing consumers keep working) and `meta` carries the pagination
// summary: { total, page, pageSize, totalPages }.
export function okPaginated(data: unknown, meta: unknown, status = 200): Response {
  return Response.json({ ok: true, data, meta }, { status });
}

export function deleted(): Response {
  return ok(undefined, 200);
}

export function badRequest(message = "Requisito inválido. Verifique os dados enviados."): Response {
  return Response.json({ ok: false, error: message }, { status: 400 });
}

export function notFound(message = "Recurso não encontrado."): Response {
  return Response.json({ ok: false, error: message }, { status: 404 });
}

export function conflict(message = "Recurso já existe."): Response {
  return Response.json({ ok: false, error: message }, { status: 409 });
}

export function internal(message = "Ocorreu um erro interno. Tente novamente."): Response {
  return Response.json({ ok: false, error: message }, { status: 500 });
}
