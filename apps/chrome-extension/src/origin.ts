export function isBuiltInT3Origin(url: URL): boolean {
  if (
    url.protocol === "https:" &&
    (url.hostname === "app.t3.codes" || url.hostname.endsWith(".app.t3.codes"))
  ) {
    return true;
  }
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    (url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname === "::1")
  );
}

export function extensionHostPattern(url: URL): string {
  const hostname = url.hostname.includes(":")
    ? `[${url.hostname.replace(/^\[(.*)\]$/u, "$1")}]`
    : url.hostname;
  return `${url.protocol}//${hostname}/*`;
}

export function customContentScriptId(pattern: string): string {
  let hash = 2_166_136_261;
  for (const character of pattern) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return `t3code-custom-${(hash >>> 0).toString(16)}`;
}

export function isCustomHostPattern(pattern: string): boolean {
  if (!pattern.endsWith("/*")) return false;
  try {
    return !isBuiltInT3Origin(new URL(pattern.slice(0, -1)));
  } catch {
    return false;
  }
}

export function parseHttpUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}
