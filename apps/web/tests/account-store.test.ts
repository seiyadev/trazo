import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { markSignedOut, refreshAccount, useAccount } from "@/features/account/account-store";

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("account store", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: true });
    useAccount.setState({ status: "checking", account: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("is signed in when /api/me answers with an account", async () => {
    fetchMock.mockResolvedValue(respond(200, { id: "u1", name: "Ana", image: null }));
    await refreshAccount();
    expect(useAccount.getState()).toEqual({ status: "signed-in", account: { id: "u1", name: "Ana", image: null } });
  });

  it("is signed out on 401", async () => {
    fetchMock.mockResolvedValue(respond(401, { code: "unauthorized" }));
    await refreshAccount();
    expect(useAccount.getState()).toEqual({ status: "signed-out", account: null });
  });

  it("keeps the last account but reports unreachable when the server is down", async () => {
    useAccount.setState({ status: "signed-in", account: { id: "u1", name: "Ana", image: null } });
    fetchMock.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    await refreshAccount();
    expect(useAccount.getState()).toEqual({ status: "unreachable", account: { id: "u1", name: "Ana", image: null } });
  });

  it("shares one request between simultaneous refreshes", async () => {
    fetchMock.mockResolvedValue(respond(401, { code: "unauthorized" }));
    await Promise.all([refreshAccount(), refreshAccount(), refreshAccount()]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("forgets the account on sign-out", () => {
    useAccount.setState({ status: "signed-in", account: { id: "u1", name: "Ana", image: null } });
    markSignedOut();
    expect(useAccount.getState()).toEqual({ status: "signed-out", account: null });
  });
});
