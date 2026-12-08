# VanJS seed spike

This folder is the original one-screen VanJS spike used to compare against the
SolidJS prototype. It is **frozen** and **not deployed**.

- The active app is at the repository root and includes the same ideas in
  modular form (`lib/`, `components/`, `routes/`).
- The spike is Spanish-only and has no login/i18n; it was a design/code
  experiment.
- It has no build step and uses the vendored VanJS file in `vendor/`.
- Code, CSS and icon markup here were written for this project; no code or
  assets from the reference repositories were copied.

Run it if you want the original side-by-side artifact:

```sh
node experiments/vanjs/serve.mjs
# http://127.0.0.1:5174/
```
