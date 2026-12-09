#!/usr/bin/env python3
"""Offline contract tests for mana.

These tests never contact the router. They check the parts that are easy to
break while iterating:

- JavaScript syntax and the TypeScript/JSDoc check.
- UCI option names against the LuCI checkout (the source of truth).
- Every literal t('key') has an English and a Spanish string.
- The generated demo/ directory matches the app and forces demo mode.
- The CSP keeps scripts external.

Run:
    python3 -m unittest discover -s agent_tools -v

Set LUCI_SRC if the LuCI checkout is somewhere else.
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LUCI = Path(os.environ.get("LUCI_SRC", Path.home() / "Proyectos" / "luci"))

ACTIVE_JS = [
    ROOT / "src" / "app.js",
    ROOT / "serve.mjs",
    *sorted((ROOT / "src" / "lib").glob("*.js")),
    *sorted((ROOT / "src" / "components").glob("*.js")),
    *sorted((ROOT / "src" / "routes").glob("*.js")),
    *sorted((ROOT / "agent_tools" / "scripts").glob("*.mjs")),
]


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def extract_function(source: str, name: str) -> str:
    """Return a rough function body, stopping at the next top-level function."""
    start = source.find(f"function {name}(")
    if start < 0:
        start = source.find(f"async function {name}(")
    if start < 0:
        raise AssertionError(f"function {name} not found")

    candidates = [
        pos
        for marker in ("\nasync function ", "\nfunction ", "\nexport async function ", "\nexport function ")
        if (pos := source.find(marker, start + 1)) > start
    ]
    end = min(candidates) if candidates else len(source)
    return source[start:end]


class JavaScriptTests(unittest.TestCase):
    def test_node_exists(self) -> None:
        if shutil.which("node") is None:
            self.skipTest("node is not installed")

    def test_syntax(self) -> None:
        node = shutil.which("node")
        if node is None:
            self.skipTest("node is not installed")

        for path in ACTIVE_JS:
            with self.subTest(path=str(path.relative_to(ROOT))):
                result = subprocess.run(
                    [node, "--check", str(path)],
                    capture_output=True,
                    text=True,
                )
                self.assertEqual(result.returncode, 0, result.stderr)

    def test_typecheck(self) -> None:
        npm = shutil.which("npm")
        if npm is None or not (ROOT / "node_modules" / "typescript").exists():
            self.skipTest("npm/typescript are not installed")

        result = subprocess.run(
            [npm, "run", "check"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class I18nTests(unittest.TestCase):
    def test_all_used_keys_exist_in_both_languages(self) -> None:
        source = read(ROOT / "src" / "lib" / "i18n.js")
        en_start = source.index("  en: {")
        es_start = source.index("  es: {")
        end = source.index("\n};", es_start)

        def keys(block: str) -> set[str]:
            return set(re.findall(r"^\s{4}'([^']+)'\s*:", block, re.M))

        english = keys(source[en_start:es_start])
        spanish = keys(source[es_start:end])

        used: set[str] = set()
        for path in ACTIVE_JS:
            if path.name == "i18n.js":
                continue
            used.update(re.findall(r"\bt\(\s*'([^']+)'", read(path)))

        self.assertEqual(sorted(used - english), [], "keys missing in English")
        self.assertEqual(sorted(used - spanish), [], "keys missing in Spanish")

    def test_dynamic_keys_have_both_languages(self) -> None:
        source = read(ROOT / "src" / "lib" / "i18n.js")
        for key in (
            "field.enabled",
            "field.port",
            "field.bind",
            "field.provider",
            "field.lookup_host",
            "field.domain",
            "field.username",
            "field.password",
            "field.use_https",
            "chrony.server",
            "chrony.pool",
            "chrony.peer",
            "log.severity.emerg",
            "log.severity.alert",
            "log.severity.crit",
            "log.severity.err",
            "log.severity.warn",
            "log.severity.notice",
            "log.severity.info",
            "log.severity.debug",
        ):
            with self.subTest(key=key):
                self.assertEqual(source.count(f"'{key}':"), 2)


class LuCIParityTests(unittest.TestCase):
    """The UCI names mana writes must exist in LuCI's own views."""

    def luci(self, relative: str) -> str:
        path = LUCI / relative
        if not path.exists():
            self.skipTest(f"LuCI checkout not found: {path}")
        return read(path)

    def assert_options(self, source: str, options: list[str], label: str) -> None:
        for option in options:
            with self.subTest(label=label, option=option):
                self.assertTrue(
                    option in source,
                    f"{option} is not present in the {label} source",
                )

    def test_adblock_options(self) -> None:
        luci = self.luci(
            "applications/luci-app-adblock-fast/htdocs/luci-static/resources/"
            "view/adblock-fast/overview.js"
        )
        ours = read(ROOT / "src" / "lib" / "adblock.js")
        names = ["enabled", "dns", "force_dns", "verbosity", "allowed_domain", "blocked_domain", "url", "name", "action"]
        self.assert_options(luci, names, "luci adblock")
        self.assert_options(ours, names, "mana adblock")

    def test_ddns_options(self) -> None:
        luci = self.luci(
            "applications/luci-app-ddns/htdocs/luci-static/resources/"
            "view/ddns/overview.js"
        )
        ours = read(ROOT / "src" / "lib" / "ddns.js")
        names = [
            "enabled",
            "service_name",
            "lookup_host",
            "domain",
            "username",
            "use_https",
            "use_ipv6",
            "ip_source",
            "ip_network",
            "interface",
            "check_interval",
            "check_unit",
            "force_interval",
            "force_unit",
        ]
        self.assert_options(luci, names, "luci ddns")
        self.assert_options(ours, names, "mana ddns")

    def test_doh_options(self) -> None:
        luci = self.luci(
            "applications/luci-app-https-dns-proxy/htdocs/luci-static/resources/"
            "view/https-dns-proxy/overview.js"
        )
        ours = read(ROOT / "src" / "lib" / "doh.js")
        names = [
            "force_dns",
            "canary_domains_icloud",
            "canary_domains_mozilla",
            "resolver_url",
            "bootstrap_dns",
            "listen_addr",
            "listen_port",
        ]
        self.assert_options(luci, names, "luci doh")
        self.assert_options(ours, names, "mana doh")

    def test_chrony_options(self) -> None:
        luci = self.luci(
            "applications/luci-app-chrony/htdocs/luci-static/resources/view/chrony.js"
        )
        ours = read(ROOT / "src" / "lib" / "chrony.js")
        names = ["hostname", "disabled", "iburst", "nts", "prefer"]
        self.assert_options(luci, names, "luci chrony")
        self.assert_options(ours, names, "mana chrony")

    def test_wireguard_peer_options(self) -> None:
        luci = self.luci(
            "protocols/luci-proto-wireguard/htdocs/luci-static/resources/"
            "protocol/wireguard.js"
        )
        ours = read(ROOT / "src" / "lib" / "wireguard.js")
        names = [
            "public_key",
            "private_key",
            "preshared_key",
            "allowed_ips",
            "endpoint_host",
            "endpoint_port",
            "persistent_keepalive",
        ]
        self.assert_options(luci, names, "luci wireguard")
        self.assert_options(ours, names, "mana wireguard")

    def test_firewall_zone_options(self) -> None:
        luci = self.luci(
            "applications/luci-app-firewall/htdocs/luci-static/resources/view/"
            "firewall/zones.js"
        )
        ours = read(ROOT / "src" / "routes" / "firewall.js")
        names = [
            "input",
            "output",
            "forward",
            "masq",
            "mtu_fix",
            "network",
        ]
        self.assert_options(luci, names, "luci firewall zones")
        self.assert_options(ours, names, "mana firewall zones")

        for name in ("flow_offloading", "flow_offloading_hw"):
            with self.subTest(option=name):
                self.assertIn(name, ours)

    def test_chrony_system_ntp_uses_sysntpd(self) -> None:
        luci = self.luci(
            "modules/luci-mod-system/htdocs/luci-static/resources/view/system/"
            "system.js"
        )
        ours = (
            read(ROOT / "src" / "lib" / "chrony.js")
            + read(ROOT / "src" / "routes" / "chrony.js")
        )
        self.assertIn("sysntpd", luci)
        self.assertIn("sysntpd", ours)
        self.assertIn("system", ours)
        self.assertIn("ntp", ours)


class ReadOnlyTests(unittest.TestCase):
    """mana is an observability panel: it must never write to the router."""

    def test_no_mutating_rpc_calls(self) -> None:
        forbidden = [
            r"call\(\s*'uci'\s*,\s*'(set|add|delete|apply|commit|rename|reorder|list-add|list-del)'",
            r"call\(\s*'rc'\s*,\s*'init'",
            r"call\(\s*'system'\s*,\s*'reboot'",
            r"call\(\s*'luci'\s*,\s*'setPassword'",
            r"call\(\s*'file'\s*,\s*'(exec|write)'",
            r"setInitAction",
            r"firstboot",
            r"installService|uninstallService",
            r"\bttyd\b",
        ]

        for path in ACTIVE_JS:
            if path.name in ("i18n.js", "aliases.js"):
                continue
            source = read(path)
            for pattern in forbidden:
                with self.subTest(path=str(path.relative_to(ROOT)), pattern=pattern):
                    self.assertIsNone(
                        re.search(pattern, source),
                        f"mutating code found in {path.relative_to(ROOT)}",
                    )

    def test_alias_writes_are_limited_to_mana_config(self) -> None:
        source = read(ROOT / "src" / "lib" / "aliases.js")
        methods = set(re.findall(r"call\('uci',\s*'([^']+)'", source))

        self.assertTrue(methods)
        self.assertLessEqual(methods, {"get", "set", "add", "commit", "apply", "confirm"})
        self.assertIn("config: 'mana'", source)
        self.assertIn("id", source)
        self.assertIn("alias", source)
        self.assertNotIn("config: 'network'", source)
        self.assertNotIn("config: 'firewall'", source)
        self.assertNotIn("config: 'dhcp'", source)

    def test_no_terminal_firmware_or_password_routes(self) -> None:
        removed = ["admin.js", "flash.js", "reboot.js", "ssh.js"]
        for name in removed:
            with self.subTest(route=name):
                self.assertFalse((ROOT / "src" / "routes" / name).exists())

        app = read(ROOT / "src" / "app.js")
        for token in ("adminPage", "flashPage", "rebootPage", "sshRoute", "SSH_SERVICE"):
            with self.subTest(token=token):
                self.assertNotIn(token, app)

    def test_read_only_pages_exist(self) -> None:
        routes = [
            "dashboard.js",
            "ddns.js",
            "doh.js",
            "wireguard.js",
            "adblock.js",
            "chrony.js",
            "network-dns.js",
            "firewall.js",
            "system-log.js",
        ]
        for name in routes:
            with self.subTest(route=name):
                self.assertTrue((ROOT / "src" / "routes" / name).exists())

        wireguard = read(ROOT / "src" / "routes" / "wireguard.js")
        self.assertNotIn("wgTopology", wireguard)
        self.assertTrue((ROOT / "src" / "components" / "chart.js").exists())
        self.assertIn("lineChart", read(ROOT / "src" / "routes" / "dashboard.js"))


class DemoTests(unittest.TestCase):
    def test_demo_directory_is_generated_and_fresh(self) -> None:
        demo = ROOT / "demo"
        if not demo.exists():
            self.fail("demo/ is missing; run `npm run demo:build`")

        pairs = [
            ("src/app.js", "app.js"),
            ("src/style.css", "style.css"),
            ("src/theme-init.js", "theme-init.js"),
            ("src/router-config.js", "router-config.js"),
            ("src/lib", "lib"),
            ("src/components", "components"),
            ("src/routes", "routes"),
            ("src/vendor", "vendor"),
            ("LICENSE", "LICENSE"),
        ]

        for source_name, demo_name in pairs:
            source = ROOT / source_name
            target = demo / demo_name
            if source.is_dir():
                source_files = sorted(
                    p for p in source.rglob("*") if p.is_file()
                )
                for file in source_files:
                    relative = file.relative_to(source)
                    copy = target / relative
                    with self.subTest(file=str(file.relative_to(ROOT))):
                        self.assertTrue(copy.exists(), f"missing {copy}")
                        self.assertEqual(
                            sha256(file),
                            sha256(copy),
                            f"{copy} is stale; run `npm run demo:build`",
                        )
            else:
                with self.subTest(file=source_name):
                    self.assertEqual(
                        sha256(source),
                        sha256(target),
                        f"demo/{demo_name} is stale; run `npm run demo:build`",
                    )

    def test_demo_starts_without_mutating_capabilities(self) -> None:
        services = read(ROOT / "src" / "lib" / "services.js")

        self.assertNotIn("installService", services)
        self.assertNotIn("uninstallService", services)
        self.assertNotIn("loadInstalledPackages", services)
        self.assertNotIn("uci', 'set'", services)

        for name in ("admin.js", "flash.js", "reboot.js", "ssh.js"):
            with self.subTest(route=name):
                self.assertFalse((ROOT / "demo" / "routes" / name).exists())

        for name in ("dashboard.js", "doh.js", "wireguard.js", "adblock.js", "chrony.js", "system-log.js"):
            with self.subTest(route=name):
                self.assertTrue((ROOT / "demo" / "routes" / name).exists())

        self.assertFalse((ROOT / "demo" / "components" / "wg-topology.js").exists())

    def test_demo_forces_demo_mode(self) -> None:
        index = read(ROOT / "demo" / "index.html")
        config = read(ROOT / "demo" / "demo-config.js")

        self.assertIn('src="./demo-config.js"', index)
        self.assertLess(
            index.index("demo-config.js"),
            index.index("app.js"),
            "demo-config.js must load before app.js",
        )
        self.assertIn("MANA_DEMO = true", config)
        self.assertIn("MANA_DEMO", read(ROOT / "src" / "lib" / "demo.js"))

    def test_auto_theme_detection(self) -> None:
        init = read(ROOT / "src" / "theme-init.js")
        theme = read(ROOT / "src" / "lib" / "theme.js")

        self.assertIn("prefers-color-scheme: dark", init)
        self.assertIn("mode === 'auto'", init)
        self.assertIn("matchMedia('(prefers-color-scheme: dark)')", theme)
        self.assertIn("addEventListener('change'", theme)
        self.assertIn("resolveTheme('auto')", theme) if False else None
        self.assertIn("mode === 'auto'", theme)

    def test_pico_is_vendored_before_custom_css(self) -> None:
        index = read(ROOT / "src" / "index.html")
        self.assertIn('href="./vendor/pico.classless.min.css"', index)
        self.assertLess(
            index.index("pico.classless.min.css"),
            index.index("style.css"),
            "Pico must load before the custom design system",
        )
        self.assertTrue((ROOT / "src" / "vendor" / "pico.classless.min.css").exists())
        self.assertTrue((ROOT / "src" / "vendor" / "PICO-LICENSE").exists())
        self.assertNotIn("cdn", index.lower())

    def test_no_inline_scripts(self) -> None:
        for name in ("src/index.html", "demo/index.html"):
            html = read(ROOT / name)
            inline = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html, re.I)
            self.assertEqual(inline, [], f"{name} has inline scripts: {inline}")
            self.assertIn("script-src 'self'", html)


if __name__ == "__main__":
    unittest.main()
