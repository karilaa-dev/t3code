const openSources = new Set<string>();
const listeners = new Set<(open: boolean) => void>();
let publishedOpen = false;

function publish(): void {
  const open = openSources.size > 0;
  if (open === publishedOpen) return;
  publishedOpen = open;
  for (const listener of listeners) listener(open);
}

export function setCodexMicroComposerNavigationOpen(source: string, open: boolean): void {
  const changed = open ? !openSources.has(source) : openSources.has(source);
  if (!changed) return;
  if (open) openSources.add(source);
  else openSources.delete(source);
  publish();
}

export function clearCodexMicroComposerNavigationSource(source: string): void {
  if (!openSources.delete(source)) return;
  publish();
}

export function subscribeCodexMicroComposerNavigation(
  listener: (open: boolean) => void,
): () => void {
  listeners.add(listener);
  listener(publishedOpen);
  return () => listeners.delete(listener);
}
