import { beforeEach, describe, expect, it } from "vitest";

import { DEFAULT_DEVICE_SETTINGS, getDeviceSettings, setMeta, updateDeviceSettings } from "@/lib/db/meta";
import type { DeviceSettings } from "@/lib/db/types";

import { resetDb } from "./helpers";

describe("device settings", () => {
  beforeEach(resetDb);

  it("returns the defaults when nothing is stored", async () => {
    expect(await getDeviceSettings()).toEqual(DEFAULT_DEVICE_SETTINGS);
  });

  it("fills the new pen fields on settings stored by v1", async () => {
    const v1 = { penMode: true, penDetected: true } as DeviceSettings;
    await setMeta("settings", v1);

    expect(await getDeviceSettings()).toEqual({
      penMode: true,
      penDetected: true,
      oneFingerPan: true,
      penHoverPreview: true,
    });
  });

  it("a patch keeps the other fields", async () => {
    await updateDeviceSettings({ penMode: true, penDetected: true });
    await updateDeviceSettings({ oneFingerPan: false });

    expect(await getDeviceSettings()).toEqual({
      penMode: true,
      penDetected: true,
      oneFingerPan: false,
      penHoverPreview: true,
    });
  });
});
