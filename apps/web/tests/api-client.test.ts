import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { apiFetch, errorCodeFor } from "@/lib/api/client";
import { AppError } from "@/lib/errors";

const okSchema = z.object({ ok: z.literal(true) });

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("apiFetch", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("calls the same-origin API with the session cookie and a JSON body", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    await expect(apiFetch("/things", { method: "POST", body: { a: 1 }, schema: okSchema })).resolves.toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/things");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      body: '{"a":1}',
      headers: { "Content-Type": "application/json" },
    });
  });

  it("uses the call's meaning for a status before the generic code", async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, { code: "forbidden" }));
    const request = { method: "POST" as const, schema: okSchema, statusErrors: { 403: "room/images-off" as const } };
    await expect(apiFetch("/x", request)).rejects.toMatchObject({ code: "room/images-off" });
    fetchMock.mockResolvedValue(jsonResponse(409, { code: "conflict" }));
    await expect(apiFetch("/x", request)).rejects.toMatchObject({ code: "server/rejected" });
  });

  it("rejects responses that do not match the schema", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: "yes" }));
    await expect(apiFetch("/things", { schema: okSchema })).rejects.toMatchObject({ code: "server/rejected" });
  });

  it("reports offline when the network is down", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(apiFetch("/things", { schema: okSchema })).rejects.toMatchObject({ code: "network/offline" });
  });

  it("reports the server as unavailable when fetch fails while online", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await apiFetch("/things", { schema: okSchema }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "server/unavailable" });
  });
});

describe("errorCodeFor", () => {
  it.each([
    [401, { code: "unauthorized" }, "auth/required"],
    [403, { code: "forbidden" }, "auth/forbidden"],
    [429, { code: "rate_limited" }, "server/unavailable"],
    [500, { code: "internal" }, "server/unavailable"],
    [400, { code: "invalid_request" }, "server/rejected"],
    [404, { code: "not_found" }, "server/rejected"],
  ])("maps %i %o to %s", async (status, body, expected) => {
    expect(await errorCodeFor(jsonResponse(status, body))).toBe(expected);
  });

  it.each([
    [502, "server/unavailable"],
    [504, "server/unavailable"],
    [401, "auth/required"],
    [404, "server/rejected"],
  ])("maps a bare %i from a proxy to %s", async (status, expected) => {
    expect(await errorCodeFor(new Response("Bad Gateway", { status }))).toBe(expected);
  });
});
