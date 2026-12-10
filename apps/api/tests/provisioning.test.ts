import type { ValidateUserInfoSource } from "better-auth";
import { describe, expect, it } from "vitest";
import { checkProvisioning, isAllowedGithubId, NOT_ALLOWED } from "../src/auth/provisioning.js";

const ALLOWLIST = ["107567624"];

function github(id: unknown, action: ValidateUserInfoSource["action"] = "create-user"): ValidateUserInfoSource {
  return { action, method: "oauth", oauth: { providerId: "github", profile: { id } } };
}

describe("isAllowedGithubId", () => {
  it.each([107567624, "107567624"])("accepts the allowlisted id %s", (id) => {
    expect(isAllowedGithubId(id, ALLOWLIST)).toBe(true);
  });

  it.each([1, "1", undefined, null, "", { id: 107567624 }])("rejects %s", (id) => {
    expect(isAllowedGithubId(id, ALLOWLIST)).toBe(false);
  });

  it("rejects everyone when the allowlist is empty", () => {
    expect(isAllowedGithubId(107567624, [])).toBe(false);
  });
});

describe("checkProvisioning", () => {
  it.each(["create-user", "link-account", "sign-in"] as const)("lets the allowlisted GitHub id %s", (action) => {
    expect(checkProvisioning(github(107567624, action), ALLOWLIST)).toBeUndefined();
  });

  it.each(["create-user", "link-account", "sign-in"] as const)("rejects other GitHub ids on %s", (action) => {
    expect(checkProvisioning(github(42, action), ALLOWLIST)).toEqual(NOT_ALLOWED);
  });

  it("rejects other OAuth providers even with an allowlisted id", () => {
    const source: ValidateUserInfoSource = {
      action: "create-user",
      method: "oauth",
      oauth: { providerId: "google", profile: { id: 107567624 } },
    };
    expect(checkProvisioning(source, ALLOWLIST)).toEqual(NOT_ALLOWED);
  });

  it.each(["email-password", "magic-link", "anonymous"])("rejects sign-up by %s", (method) => {
    expect(checkProvisioning({ action: "create-user", method }, ALLOWLIST)).toEqual(NOT_ALLOWED);
  });

  it("lets the e2e plugin create users", () => {
    expect(checkProvisioning({ action: "create-user", method: "e2e-test" }, ALLOWLIST)).toBeUndefined();
  });
});
