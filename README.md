# Have a Grate Tour

Stay on tour from **1965 to 1995** — trade goods on Shakedown Street, craft tie-dyes and hemp bracelets in interactive workshops, keep your van running through highway emergencies, and fill your stamp book and songbook with real historical setlists.

## Live Music

Use the in-game **Play random show** control to stream Grateful Dead concert tracks from the Internet Archive's Live Music Archive. Tracks continue through the selected show and then move on to another random show. Music starts only after you press play and has its own playback and volume controls, separate from the game's sound effects.

## Run Locally

```bash
npm install
npm run dev
```

## Deploy to GitHub Pages

This repository is pre-configured with a relative Vite `base: './'` and a GitHub Actions workflow (`.github/workflows/deploy.yml`).

**Required one-time GitHub setup (fixes `Get Pages site failed / Not Found`):**

1. Push this repository to GitHub (on `main` or `master`).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, change the dropdown from *Deploy from a branch* to **GitHub Actions**.
4. Re-run the failed workflow in the **Actions** tab (or push a new commit) — your game will build and publish automatically.
