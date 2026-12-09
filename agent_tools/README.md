# mana contract tests

Offline Python tests for the parts that break silently. They never contact a
router and need no third-party packages.

```sh
python3 -m unittest discover -s agent_tools -v
```

What they check:

- `node --check` for every active JavaScript file, plus `npm run check`.
- Every literal `t('key')` exists in both the English and Spanish dictionaries.
- UCI option names used by mana exist in the LuCI checkout
  (`LUCI_SRC`, default `~/Proyectos/luci`). This already caught
  `ttyd` using `enabled` instead of its real `enable` option.
- The generated `demo/` files match the app, and the demo loads
  `demo-config.js` before `app.js`.
- No inline scripts; the CSP keeps `script-src 'self'`.

Run `npm run demo:build` before the demo test if you changed app files.

## Node scripts

`agent_tools/scripts/` contains the demo builder/server and the LuCI contract validator.

## Experiments

`experiments/vanjs/` is the original VanJS spike, kept for reference only. It is not built, tested or deployed.
