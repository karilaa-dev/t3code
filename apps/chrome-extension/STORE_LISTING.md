# Chrome Web Store listing

## Short description

Use one official Codex Micro across trusted T3 Code browser tabs.

## Detailed description

T3 Code · Codex Micro connects the official hardware directly through Chrome WebHID. Grant the
device once from the toolbar popup, then use the same control mapping and lighting setup on official
T3 Code channels, local development servers, and self-hosted sites you approve individually.

Only the focused T3 Code tab receives physical controls or controls device lighting. The extension
contains no analytics, advertising, remote code, network client, or native helper.

## Single purpose

Connect and route official Codex Micro controls and lighting to trusted T3 Code web applications.

## Permission justification

- `activeTab`: identify the current host after the user clicks the toolbar icon.
- `scripting`: install the T3 Code bridge on a self-hosted host the user explicitly approves.
- `storage`: retain shared device settings and reconnect intent.
- Optional host access: grant only a selected self-hosted T3 Code hostname at runtime.

## Privacy disclosure

Device reports and settings remain in the local Chrome profile. No personal data is sold, shared,
transmitted, or used outside the extension's single purpose.
