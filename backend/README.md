# Host the visual editor separately from public GitHub Pages

Python 3.9+; standard library only. Run one process behind HTTPS (forward the public Host header and do not expose its private port). Serve the checkout at the origin root; use the backend's /edit/ link, not the static Pages copy, to save changes.

1. Register a **GitHub App** owned by Fazwalrus. Set its OAuth callback to `https://EDITOR-HOST/api/callback`. Install the app on **only** `Fazwalrus/android-releases`, with repository Contents and Pull requests read/write and Metadata read. Disable webhooks unless needed for unrelated purposes. No Actions permission is needed; no app installation private key is used here.
2. Set `EDITOR_ORIGIN=https://EDITOR-HOST`, `EDITOR_GITHUB_CLIENT_ID`, and `EDITOR_GITHUB_CLIENT_SECRET` in the hosting service's private environment. Optionally set `PORT` (8765 by default); use `BIND=0.0.0.0` only when the host places the service behind its HTTPS gateway.
3. Run `python3 backend/server.py`. Login is restricted to the numeric ID of Fazwalrus. Session credentials are kept only in process memory; restarting the backend requires another sign-in.
4. Merge the **implementation** PR before using Save draft in production. Saves read the current main content, validate it against its existing schema, and write only that content file to a new branch for review. Draft PRs on this public repository are visible on GitHub; they do not update Pages until merged.

Local mode on the owner's computer: authenticate `gh` to GitHub first, then run `EDITOR_LOCAL=1 python3 backend/server.py` and open `http://127.0.0.1:8765/edit/`. Never reverse proxy this mode or bind it beyond loopback. It relies on the computer owner's local GitHub CLI session and checks the same owner ID. No browser token is exposed. Until the implementation lands on main, test against mocks or preview the static site without saving.

Run tests: `cd backend && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v`.
