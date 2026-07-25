import { describe, expect, it } from "@effect/vitest";

import {
  customContentScriptId,
  extensionHostPattern,
  isBuiltInT3Origin,
  isCustomHostPattern,
  parseHttpUrl,
} from "./origin";

describe("Codex Micro extension origins", () => {
  it("recognizes only official app and loopback origins by default", () => {
    expect(isBuiltInT3Origin(new URL("https://app.t3.codes/settings"))).toBe(true);
    expect(isBuiltInT3Origin(new URL("https://nightly.app.t3.codes/"))).toBe(true);
    expect(isBuiltInT3Origin(new URL("http://localhost:5733/"))).toBe(true);
    expect(isBuiltInT3Origin(new URL("http://[::1]:5733/"))).toBe(true);
    expect(isBuiltInT3Origin(new URL("https://t3.codes/"))).toBe(false);
    expect(isBuiltInT3Origin(new URL("https://example.com/"))).toBe(false);
  });

  it("uses scheme and host match patterns without broad all-site access", () => {
    expect(extensionHostPattern(new URL("https://self-hosted.example:8443/"))).toBe(
      "https://self-hosted.example/*",
    );
    expect(customContentScriptId("https://self-hosted.example/*")).toBe(
      customContentScriptId("https://self-hosted.example/*"),
    );
    expect(parseHttpUrl("chrome://extensions")).toBeUndefined();
  });

  it("keeps lookalike custom hosts visible for explicit revocation", () => {
    expect(isCustomHostPattern("https://self-hosted.example/*")).toBe(true);
    expect(isCustomHostPattern("https://notapp.t3.codes.example/*")).toBe(true);
    expect(isCustomHostPattern("https://app.t3.codes/*")).toBe(false);
    expect(isCustomHostPattern("http://[::1]/*")).toBe(false);
  });
});
