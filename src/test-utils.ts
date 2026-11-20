/**
 * Stand-ins for a fetch `Response` in unit tests. Unlike a real one, the body can be read any number of times,
 * so one object can answer every call of a mocked `fetch` (retries, fallback URLs, cache tests).
 */
function stubResponse(status: number, body: string, contentType: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": contentType }),
    text: async () => body,
    json: async () => JSON.parse(body),
  } as Response;
}

/** An API answer with a JSON body (`{}` by default). */
export function jsonResponse(status: number, body: unknown = {}): Response {
  return stubResponse(status, JSON.stringify(body), "application/json; charset=utf-8");
}

/**
 * The KRS API's technical-break page, as served on 2026-11-20 with HTTP 200 and `content-type: text/html`
 * instead of JSON. Only its title is known to be exact; the rest is shortened.
 */
export const MAINTENANCE_PAGE =
  '<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>Przerwa techniczna</title></head>' +
  "<body><h1>Przerwa techniczna</h1></body></html>";

/** An HTML answer – by default the technical-break page with HTTP 200, as observed. */
export function htmlResponse(status = 200, html = MAINTENANCE_PAGE, contentType = "text/html; charset=utf-8"): Response {
  return stubResponse(status, html, contentType);
}
