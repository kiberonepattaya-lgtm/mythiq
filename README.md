# MYTHIQ

`bun run dev` - dev server. `bun run build` - builds one standalone `index.html` (plus the PWA files below).

## How to install as an app / host it free

### English

**Opening `index.html` by double-click works** (file://), but then it is a plain web page: a browser cannot install it and a service worker cannot cache it. Installing and real offline mode need the site to be served over **https or localhost**.

**Try it locally (localhost counts as secure):**

```
bun run start      # build + serve on http://localhost:4173
bun run serve      # serve only (after a build)
```

Open http://localhost:4173 in Chrome/Edge, then use the install icon in the address bar or Cabinet > Settings & account > "Install app". After the first load the status shows "Offline ready": stop the server and reload - it still opens. On iPhone/iPad (Safari): Share > Add to Home Screen.

**Host it free** - upload these files from the project root, keeping them together in one folder: `index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (and the `scares/` folder if you use it). All three hosts give you https automatically:

- **GitHub Pages**: create a repo, upload the files, Settings > Pages > deploy from the `main` branch (root). Your link: `https://<user>.github.io/<repo>/`.
- **Netlify**: open app.netlify.com/drop and drag the folder in.
- **Cloudflare Pages**: Workers & Pages > Create > Pages > "Upload assets", drag the folder in.

When you publish a new build, upload the new files; users see a "New version available - Reload" notice.

### Русский

**`index.html` открывается двойным кликом** (file://) и работает, но это просто веб-страница: браузер не сможет её установить, а service worker не сможет закэшировать. Для установки и настоящего офлайн-режима сайт должен открываться по **https или localhost**.

**Проверить локально (localhost считается безопасным):**

```
bun run start      # сборка + сервер на http://localhost:4173
bun run serve      # только сервер (после сборки)
```

Откройте http://localhost:4173 в Chrome/Edge, нажмите значок установки в адресной строке или Кабинет > Settings & account > "Install app". После первой загрузки появится статус "Offline ready": остановите сервер и обновите страницу - сайт всё равно откроется. На iPhone/iPad (Safari): Поделиться > На экран «Домой».

**Бесплатный хостинг** - загрузите из корня проекта в одну папку файлы: `index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (и папку `scares/`, если она используется). На всех трёх сервисах https включается автоматически:

- **GitHub Pages**: создайте репозиторий, загрузите файлы, Settings > Pages > ветка `main` (root). Ссылка: `https://<user>.github.io/<repo>/`.
- **Netlify**: откройте app.netlify.com/drop и перетащите папку.
- **Cloudflare Pages**: Workers & Pages > Create > Pages > "Upload assets", перетащите папку.

После новой сборки загрузите новые файлы: у пользователей появится уведомление "New version available - Reload".
