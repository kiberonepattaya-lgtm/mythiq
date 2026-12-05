---
name: mythiq-feature
description: How the MYTHIQ site (React + Vite + TypeScript + Tailwind + three.js, in this repo) is built, and the exact recipe for adding things to it - a new page, facts / trivia / Real-or-Fake items, a Settings option, a game mode or game feature, an April Fools gag, a quest or achievement - then building, checking and publishing to GitHub Pages. Use whenever the user asks to add, change or fix anything on the MYTHIQ site ("add a page", "add more facts", "add a setting", "add a game mode", "publish it").
---

# MYTHIQ: how to add things

MYTHIQ is a single-page app. `bun run build` turns `src/` into ONE standalone `index.html` (plus `sw.js`, manifest, icons) in the project root; GitHub Pages serves the root. Live: https://kiberonepattaya-lgtm.github.io/mythiq/ . Repo: kiberonepattaya-lgtm/mythiq.

## Map of the code

| Area | Where |
|---|---|
| App shell, routes, page titles | `src/App.tsx` (`Routes()` switch on the first hash segment, `lazy()` pages, `titles` map) |
| Router (hash `#/page/...`, `useRoute()`, `<Link to>`, `useNavigate()`) | `src/lib/router.tsx` |
| Pages | `src/pages/*.tsx` (Home, Discover, Library, FactPage, RealFake, Trivia, Mystery, Daily, Game, Cabinet, Wallet, Pro, Quests, Community ...) |
| Header, sidebar, dock, menu, `NAV` list | `src/components/Layout.tsx` |
| Shared UI (`Page`, `Button`, `Chip`, `Eyebrow`, `EmptyState`) | `src/components/ui.tsx` |
| Settings panel (tabs Look / Seasonal / Sound / Effects) | `src/components/ThemePanel.tsx` |
| Preferences (theme, fonts, sound, april fools ...) | `src/state/prefs.tsx` (`Prefs`, `DEFAULTS`, `applyTheme`, setters) |
| Progress / XP / Pro / wallet / auth / toast / quests state | `src/state/*.tsx` (`useDispatch`, `usePro`, `useAuth`, `useToast`) |
| Content: facts, trivia, Real-or-Fake, categories | `src/data/facts/{a,b,c,d}.ts` (registered in `facts/index.ts`), `src/data/trivia.ts`, `src/data/realfake.ts`, `src/data/categories.ts`, schemas in `src/data/types.ts` |
| Quests / achievements | `src/data/quests.ts` (`emitQuest()`), `src/data/achievements.ts` |
| Local storage helpers | `src/lib/storage.ts` (`load`, `save`; keys look like `mythiq:<thing>:v1`) |
| Seeded daily/weekly randomness | `src/lib/random.ts` (`seededFor`, `todayKey`, `dayDiff`) |
| Voice commands | `src/lib/voice.ts`, `src/lib/useVoice.ts`, site nav in `src/components/VoiceNav.tsx` |
| 3D game (F1 + plane) | `src/pages/Game.tsx` (lobby, session, results) + `src/game/*` (`f1mode.ts`, `planemode.ts`, `*scene.ts`, `runner.ts`, `ghost.ts`, `hum.ts` sound) |
| April Fools mode | `src/lib/aprilfools.ts` (logic, roasts), `src/components/AprilGags.tsx` (popups) |
| Fonts | `src/data/fonts.ts` (choices), applied in `applyTheme()` |
| Build / PWA | `scripts/finalize.ts`, `scripts/sw.template.js`, `vite.config.ts` |

## Recipes

**New page**: create `src/pages/Thing.tsx` (default export, wrap in `<Page>`), add `const Thing = lazy(() => import('./pages/Thing'))`, a `case 'thing':` in `Routes()`, and an entry in the `titles` map in `App.tsx`. To show it in menus add an item to `NAV` in `Layout.tsx` (and to `VoiceNav.tsx` if it should be voice-openable).

**New facts / trivia / Real-or-Fake**: facts use the `f(cat, id, title, hook, body, source, status?, tags?)` helper from `facts/a.ts`; put them in a new `facts/e.ts` (export an array, import it and spread it in `facts/index.ts`). Ids must be unique, `cat` must be a `CategoryId`. In trivia, `options[0]` is ALWAYS the correct answer (shuffled at runtime). Every claim must be TRUE and sourced (the site says "verified"); if unsure leave it out; check there is no duplicate title/id (grep first). British spelling, short and surprising, school friendly.

**New Settings option**: add the field to `Prefs` + `DEFAULTS` in `prefs.tsx`, a `setX` callback, add it to the `PrefsApi` type and to the context value AND its dependency array, apply it in `applyTheme()` if it changes the page, then add a control inside a `<Group>` in `ThemePanel.tsx`. If `resetTheme` should keep it, add it to that list.

**Game feature**: lobby/results UI lives in `Game.tsx`; simulation hooks are in `f1mode.ts` / `planemode.ts` (they get a `RunnerHost` and emit events back to `Game.tsx`); visuals in `f1scene.ts` / `planescene.ts`; touch state in `runner.ts` (`TouchState`). Setup options go through `Setup` + `cleanSetup()` and are saved under `mythiq:game:v1`. Keep `calm` / Focus / reduced-motion respected, keep sound behind `host.soundLevel()`.

**April Fools gag**: only run when `isAprilOn()` / `useAprilFools()` is true; Focus mode must always switch it off; never change real data (scores, XP, money); clean up timers; keep it dismissible.

**Quest / achievement**: fire `emitQuest({...})` from the place the real action happens; definitions in `data/quests.ts` / `data/achievements.ts`.

**Header items**: the top bar hides items by priority so it never overflows (classes `hp1`..`hp5`, `hp-word`, `hp-nav`, `hp-burger`, level in `data-c`, CSS at the end of `src/index.css`). New header buttons need one of those priority classes.

## House rules

- Keep it accessible: labels on icon buttons, `aria-pressed` / `role="radio"` on toggles, visible focus, works with keyboard.
- Mobile and tablet matter as much as laptops. Use Tailwind classes; avoid fixed widths; allow wrapping (`min-w-[min(100%,15rem)]` style).
- No new libraries unless truly needed. No placeholder content.
- Personal data stays on the device (localStorage); nothing is sent anywhere without being asked.

## Check, then publish

1. `bun run typecheck` while working; `bun run build` before publishing (it runs `tsc`, vite, and `scripts/finalize.ts`, which rewrites `index.html`, `sw.js` and the PWA files - commit them).
2. Look at it: `PORT=4199 bun scripts/serve.ts`, then headless Chrome screenshots of `http://localhost:4199/index.html#/page` (use `index.html`, not `app.html`; `--window-size=390,844` for phone, `1280,900` for desktop). WebGL games cannot be fully checked headless: say so instead of claiming they work.
3. Commit, then push with the credential workaround (plain `git push` hangs):
   `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin main`
4. Publish only if the build passed; tell the user the live link (Pages updates in 1-2 minutes).

Report honestly what was tested and what was not.
