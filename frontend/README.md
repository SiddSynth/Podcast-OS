# PodcastOS frontend

See the [root setup guide](../README.md) for the private backend and Compose installation.

```sh
npm ci
npm run build
npm run start -- --hostname 127.0.0.1
```

Next.js serves the UI and proxies private requests to the local Python backend. Set `PODCASTOS_PUBLIC_DEMO=1` in the frontend process to load the fixed fictional demo.

Run `npm run test:release` after building. It starts both modes and a disposable backend, checks browser interactions and reads downloaded files. Install Chromium with `npx playwright install chromium` first, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed Chromium executable. Define `PODCASTOS_TEST_PYTHON` if Python is outside the root `.venv`.
