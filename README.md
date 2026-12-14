# Family Connect — VgrusV iPhone PWA Demo

This repository publishes a **public, standalone UI preview** for iPhone Safari. It is intentionally separate from the private VgrusV application.

## Demo scope

- Responsive chat mockup with draft-only messages.
- VERDI language selection and instruction input; **translation is not connected**.
- Safari “Add to Home Screen” metadata and a minimal app-shell service worker.
- No account/login, contacts, message transmission, Bluetooth, audio/video, or real offline communications.
- No external APIs, databases, analytics, tracking scripts, or paid services.
- Do not enter real private messages. The demo displays typed text locally in the current page; it does not transmit it.

## Publish for free with GitHub Pages

1. Open **Settings → Pages** for this public repository.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Choose **main** and **/(root)**, then **Save**.
4. After GitHub reports the site is live, test: **https://gokselkaptan.github.io/vgrusv-ios-demo/**
5. On iPhone, open that HTTPS address in Safari → Share → Add to Home Screen.

> The Pages URL is only functional **after** Pages has been enabled and deployment succeeded. Nothing in this repo configures Pages settings automatically.

## Privacy and limitations

Public GitHub Pages source code and assets are visible to everyone. Never copy secrets, private VgrusV source, messages, credentials, or proprietary services here. The service worker caches only the static UI shell. This demo is not the native iOS app; Safari web capabilities are different from native Bluetooth access.

## Development

Open `index.html` in a browser to preview the interface. Service worker install requires HTTPS or localhost. No build tooling or paid account is required.
