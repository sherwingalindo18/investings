# Paluwagan

A community-savings (*paluwagan*) web app. The production app is a **Google
Apps Script** web app backed by a Google Sheet — see
[`paluwagan/`](paluwagan/) for the deployable source and
[`paluwagan/README.md`](paluwagan/README.md) for the Apps Script setup.

Because the frontend talks to the backend through `google.script.run` (which
only exists inside Apps Script), you can't just open `Index.html` in a browser.
This repo adds a small **local dev harness** so you can run and edit the site
here in code, then copy the result back into Apps Script.

## Run it locally

```bash
npm start          # serves http://localhost:8080
```

Then open <http://localhost:8080> and log in with any seeded account:

| Username | Password   | Role   |
|----------|------------|--------|
| `admin`  | `admin123` | admin  |
| `maria`  | `maria123` | member |
| `jose`   | `jose123`  | member |
| `ana`    | `ana123`   | member |

Edit [`paluwagan/Index.html`](paluwagan/Index.html) and refresh — changes show
instantly. When you're happy, paste `Index.html` (and `Code.gs` if you changed
it) back into your Apps Script project.

### How the harness works

- [`dev/server.js`](dev/server.js) — a dependency-free Node server that serves
  `paluwagan/Index.html` **as-is**, injecting the mock below so the page works
  in a normal browser.
- [`dev/mock-gas.js`](dev/mock-gas.js) — a browser reimplementation of the
  `Code.gs` backend that stands in for `google.script.run`. Data is kept in
  `localStorage` (the browser plays the role of the Google Sheet). **Keep this
  in sync with `Code.gs`** whenever you add or change a server endpoint.
- [`dev/verify.js`](dev/verify.js) — an optional Playwright smoke test
  (`npm install -D playwright` first, then `npm run verify`).

Nothing under `dev/` is deployed — only `paluwagan/Code.gs` and
`paluwagan/Index.html` go into Apps Script.

To reset the local data, clear the browser's `localStorage` (key
`paluwagan_dev_db_v1`) or run `localStorage.clear()` in the devtools console.

## Admins can join the pool

An admin is now a full participant as well: on the admin dashboard the logged-in
admin appears as their own card (marked **You**) so they can record their own
*hulog*, take a withdrawal turn, and have their balance counted in the total
pool. An admin only enters the withdrawal rotation once they set their own
withdrawal date, so admins who don't contribute are unaffected.
