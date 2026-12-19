# AGENTS.md

ptchina is a customised jschan imageboard: CommonJS Node/Express, server-rendered
Pug, MongoDB, Redis, Nginx, and PM2. `server.js` alone is not the whole app.

## Where things live

- `server.js` owns Express and Socket.IO. `worker.js` drains the Bull build queue;
  `schedules/index.js` runs periodic tasks. PM2 runs all three separately.
- `controllers/` maps URLs to middleware and handlers. `controllers/forms/`
  validates form input and calls `models/forms/`; `models/pages/` renders pages.
  Despite the name, `models/` is request/business logic, not the database layer.
- `db/` contains MongoDB access and cache invalidation. Many reads are cached in
  Redis, so bypassing these helpers or changing writes can leave stale data.
- `lib/` is shared backend logic: build queue/rendering, middleware, permissions,
  input/schema helpers, post parsing/filtering, captcha, media, Redis, etc.
- `views/` is the Pug source. `gulp/res/` holds frontend CSS/JS/icons sources; Gulp
  compiles them into ignored `static/`, which nginx serves in production (Express
  serves it only outside production). Some files under `gulp/res/js/` are generated
  from `views/includes/*.pug` by the `scripts` task; do not edit those by hand.
- `configs/secrets.js` is required but gitignored; start from
  `configs/secrets.js.example`. `configs/template.js.example` is only the seed for
  global settings in MongoDB. After initial setup, change settings in the database
  or admin UI, not in the example template.
- `migrations/` holds versioned migrations (`npx gulp migrate`). `test/` holds only
  integration tests; unit tests are colocated as `*.test.js` under `lib/`.
- `locales/` holds JSON translation catalogs; `tools/` holds maintenance scripts;
  `docker/` and `configs/nginx/` hold deployment examples.

## Setup, build, and run

You need MongoDB and Redis for normal commands. Media/captcha work also needs
ffmpeg, ImageMagick/GraphicsMagick, and fontconfig (`fc-list`) with DejaVu and
Ghostscript fonts. No Node version is pinned. On this tree, `npm ci` fails because
`package-lock.json` is out of sync, so use `npm install`. npm 12 may block
bcrypt's native install script; if `bcrypt` fails to load, its install step must
be completed before building.

```bash
cp configs/secrets.js.example configs/secrets.js  # edit DB/Redis hosts and secrets
npm install
npm run setup          # generate favicons, then full build; fetches favicon assets
npx gulp reset         # fresh install only: irreversibly wipes DB, prints admin password
npx gulp               # default rebuild; also: html, css, scripts, custompages, langs
npx gulp migrate       # apply pending migrations on an existing installation
npm run start-dev      # PM2 development: build-worker, chan, and schedules
npm start              # same PM2 stack with production environment
```

`npm run setup` must precede the first full build: Pug reads generated
`gulp/res/icons/html_code.html`, which `generate-favicon` creates. It also calls
the external favicon service. Most exported tasks (including the default, CSS,
script, and HTML builds) call `init`, opening MongoDB/Redis and loading config
from MongoDB, so there is no general service-free frontend build. Re-running
builds may print non-fatal `EEXIST` symlink warnings for `gulp/res/js/web3.js`
and `socket.io.js`. Use `npx gulp password` to reset the admin password. Do not
run `npx gulp reset` against an existing database.

For production, nginx proxies to the app and serves generated static files; PM2
is not optional if dynamic board HTML/JSON must stay up to date.

## Tests and lint

```bash
npm test                       # unit tests only (same as npm run test:unit)
npm run test:coverage
TEST_ADMIN_PASSWORD=<test password> npm run test:integration
npx eslint .                   # target changed files to avoid pre-existing errors
```

Unit tests are co-located. Captcha tests need `fc-list` and usable fonts.
Integration tests (all files directly under `test/`) mutate settings/boards and
delete them; run them against a disposable instance reset with `npx gulp reset`.
They hardcode `http://localhost` (port 80), while the backend defaults to 7000, so
normally nginx must proxy the instance. The Jest process sets `NO_CAPTCHA=1` for
itself only: also launch the server with `NO_CAPTCHA=1` or posting tests fail captcha.
`npm run test:all` includes the destructive integration suite.

ESLint 9 uses the flat `eslint.config.mjs`; `.eslintrc.json` is legacy and should
not be treated as authoritative. Lint is not currently clean: generated/tracked
files including `gulp/res/js/tegakiwindow.js`, plus a few source files, already
report errors. `npm test` is also not clean on this checkout (captcha/font
environment failures plus stale capcode/fortune expectations). Check whether a
failure predates your change before fixing unrelated code.

## Conventions and traps

- JS is CommonJS with `'use strict';`. Tabs, single quotes, semicolons, Unix
  newlines, 1TBS braces, always braces, and no consecutive blank lines are enforced.
  Comma-first continuation in long `const` declaration chains is common.
- Use `camelCase` for helpers/handlers and `PascalCase` for module singletons
  (`Posts`, `Boards`, `Mongo`). Filenames are lowercase and mostly unseparated
  (`paramconverter.js`); tests are `*.test.js`. Form handlers commonly export
  `{ paramConverter, controller }`. Follow the module's existing export shape.
- User-facing strings go through `__('English source text')`, with the same
  English string as the JSON key in every locale. `locales/pt-BR.json` currently
  has an extra closing brace: it is invalid JSON and i18n silently omits pt-BR.
- A fresh `gulp reset` leaves no boards; `/index.html` currently returns 500 until
  a board exists (board stats aggregation is empty). Use another page for a smoke
  test rather than assuming the setup command failed.
