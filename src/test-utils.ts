import { z } from "zod";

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

interface ToolResultLike {
  content: Array<{ type: string; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/**
 * Checks a successful result of a tool with an `outputSchema` the way the SDK and an MCP client see it:
 * `structuredContent` passes the schema (otherwise the SDK would turn the answer into an error), parsing drops
 * no field (so the schema describes everything the tool returns), and the text ends with the same JSON.
 * Error results carry no structured content and are returned untouched.
 */
export function expectStructuredResult<S extends z.ZodType>(result: ToolResultLike, schema: S): z.infer<S> | undefined {
  if (result.isError) {
    expect(result.structuredContent).toBeUndefined();
    return undefined;
  }
  const parsed = schema.safeParse(result.structuredContent);
  if (!parsed.success) throw new Error(`structuredContent does not match outputSchema: ${parsed.error.message}`);
  expect(parsed.data).toEqual(result.structuredContent);
  expect(result.content).toHaveLength(1);
  expect(result.content[0].text.endsWith(`\n\n${JSON.stringify(result.structuredContent)}`)).toBe(true);
  return parsed.data;
}
