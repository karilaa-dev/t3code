import { chromeApi } from "./chrome";
import { customContentScriptId, isCustomHostPattern } from "./origin";

function element<T extends HTMLElement>(selector: string): T {
  const value = document.querySelector<T>(selector);
  if (!value) throw new Error(`Missing site access element ${selector}`);
  return value;
}

const list = element<HTMLUListElement>("#custom-origins");
const count = element<HTMLElement>("#custom-count");

async function removeOrigin(pattern: string): Promise<void> {
  const id = customContentScriptId(pattern);
  const registered = await chromeApi.scripting.getRegisteredContentScripts({ ids: [id] });
  if (registered.length > 0) {
    await chromeApi.scripting.unregisterContentScripts({ ids: [id] });
  }
  await chromeApi.permissions.remove({ origins: [pattern] });
  await render();
}

async function render(): Promise<void> {
  const permissions = await chromeApi.permissions.getAll();
  const origins = (permissions.origins ?? []).filter(isCustomHostPattern).sort();
  count.textContent = `${String(origins.length)} approved`;
  list.replaceChildren();
  if (origins.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No custom sites have access.";
    list.append(empty);
    return;
  }
  for (const origin of origins) {
    const item = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = origin;
    const description = document.createElement("span");
    description.textContent = "Approved from the toolbar popup";
    const remove = document.createElement("button");
    remove.className = "remove-origin";
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => void removeOrigin(origin));
    item.append(code, description, remove);
    list.append(item);
  }
}

void render();
