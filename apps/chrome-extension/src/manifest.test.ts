import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { CODEX_MICRO_BUILT_IN_ORIGIN_PATTERNS } from "@t3tools/codex-micro/bridge";

const directory = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  NodeFS.readFileSync(NodePath.join(directory, "manifest.json"), "utf8"),
) as {
  readonly manifest_version: number;
  readonly minimum_chrome_version: string;
  readonly permissions: readonly string[];
  readonly optional_host_permissions: readonly string[];
  readonly externally_connectable?: unknown;
  readonly content_scripts: readonly { readonly matches: readonly string[] }[];
  readonly content_security_policy: { readonly extension_pages: string };
};

describe("Chrome extension manifest", () => {
  it("uses MV3, Chrome 117, and no direct webpage messaging surface", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.minimum_chrome_version).toBe("117");
    expect(manifest.externally_connectable).toBeUndefined();
    expect(manifest.content_security_policy.extension_pages).toBe(
      "script-src 'self'; object-src 'none'; base-uri 'none'",
    );
  });

  it("limits automatic injection and keeps broad hosts optional", () => {
    expect(manifest.permissions).toEqual(["activeTab", "scripting", "storage"]);
    expect(manifest.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
    expect(manifest.content_scripts[0]?.matches).toEqual(CODEX_MICRO_BUILT_IN_ORIGIN_PATTERNS);
  });
});
