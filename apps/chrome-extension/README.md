# T3 Code · Codex Micro Chrome extension

This Manifest V3 extension keeps one official Codex Micro WebHID connection available across
trusted T3 Code browser origins. It requires desktop Chrome 117 or newer and does not install a
native helper or modify device firmware.

## Build and load unpacked

From the repository root:

```sh
vp run --filter @t3tools/chrome-extension build
```

Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select
`apps/chrome-extension/dist`.

Click the extension toolbar icon and choose **Select Codex Micro** once. Official hosted channels
and loopback sites are enabled by default. For a self-hosted T3 Code page, open that page, click the
extension, and choose **Enable**; Chrome grants only that host.

## Store artifact

```sh
vp run --filter @t3tools/chrome-extension pack
```

The versioned ZIP is written under `apps/chrome-extension/artifacts/`. Store upload and signing are
deliberately not automated.

## Permissions

- `activeTab`: reads only the page selected when the toolbar icon is clicked so a self-hosted host
  can be approved intentionally.
- `scripting`: registers the isolated bridge on approved self-hosted hosts.
- `storage`: keeps the shared control mapping, brightness, auto-dim, and reconnect preference.
- Optional `http://*/*` and `https://*/*` host access: makes per-host runtime approval possible; the
  extension never requests all hosts at once.

No network requests, telemetry, remote code, cookies, browsing history, native messaging, or
arbitrary device RPC are used.
