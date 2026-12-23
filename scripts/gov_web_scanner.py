#!/usr/bin/env python3
"""Monthly two-layer scanner for the Syrian Zone Government Website Observatory (/gov-web).

Layer A (Protocol & Content Integrity):
  - DNS resolution & TLS certificate validation + expiry date
  - HTTP(S) fetch with redirect chain tracking & TTFB measurement
  - Security headers (HSTS, CSP, X-Content-Type-Options, X-Frame-Options/frame-ancestors, Referrer-Policy)
  - Mixed-content detection, .gov.sy identity, HTML metadata (<title>, lang, dir, viewport, favicon, OG/description)
  - Soft-404 / coming-soon / default server page / parked-domain / cross-host redirect / geo-block classification

Layer B (Headless Browser via Playwright + axe-core):
  - Computed RTL direction & Arabic lang check
  - Mobile viewport (390x844) horizontal overflow detection
  - Broken image detection (naturalWidth === 0)
  - WCAG 2.1 A/AA accessibility audit via axe-core

All emitted `rule_results[*].rule_id` values match `resources/data/gov_web_rules.json` verbatim.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import html.parser
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

SCANNER_VERSION = "1.0.0"
USER_AGENT = "SyrianZoneGovWebObservatory/1.0 (+https://syrianzone.sy/gov-web)"
AXE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js"
AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]

GENERIC_TITLES = {
    "",
    "home",
    "index",
    "welcome",
    "untitled",
    "document",
    "page",
    "website",
    "coming soon",
    "under construction",
    "404",
    "404 not found",
    "not found",
    "error",
    "default web site page",
    "welcome to nginx!",
    "apache2 ubuntu default page: it works",
    "plesk obsidian",
    "web server's default page",
    "الصفحة الرئيسية",
}

SOFT_404_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("default_plesk_page", re.compile(r"(web server'?s default page|plesk obsidian|default plesk page)", re.I)),
    ("default_apache_page", re.compile(r"(apache2\s+ubuntu\s+default\s+page|it works!.*apache)", re.I)),
    ("default_nginx_page", re.compile(r"(welcome to nginx!|if you see this page, the nginx web server)", re.I)),
    ("directory_listing", re.compile(r"\bindex of\s*/", re.I)),
    ("coming_soon", re.compile(r"(coming\s+soon|under\s+construction|site\s+under\s+maintenance|قريباً|قريبا|تحت\s+الصيانة|تحت\s+الإنشاء|الموقع\s+قيد\s+التطوير)", re.I)),
    ("soft_404_text", re.compile(r"(404\s+not\s+found|page\s+not\s+found|the\s+requested\s+url\s+was\s+not\s+found|الصفحة\s+غير\s+موجودة|عذراً.*غير\s+موجودة)", re.I)),
    ("parked_domain", re.compile(r"(this\s+domain\s+is\s+for\s+sale|buy\s+this\s+domain|domain\s+parked|sedoparking|afternic)", re.I)),
]

CONTACT_PATTERNS = re.compile(
    r"(اتصل\s*بنا|تواصل\s*معنا|الشكاوى|شكوى|الاقتراحات|الدعم|contact\s*us|contact|complaints|support|mailto:|tel:)",
    re.I,
)
PRIVACY_PATTERNS = re.compile(
    r"(سياسة\s*الخصوصية|الخصوصية|شروط\s*الاستخدام|الأحكام\s*والشروط|privacy\s*policy|privacy|terms\s*of\s*use|terms\s*and\s*conditions)",
    re.I,
)

# A page with more text than this is a working page, even if it says "soon" about one of its services.
COMING_SOON_MAX_CHARS = 600


def page_flags(title: str, visible_text: str) -> list[str]:
    """Names of the placeholder, error or parked-domain signs in what a visitor reads."""
    sample = f"{title}\n{visible_text[:4000]}"
    return [
        name
        for name, pattern in SOFT_404_PATTERNS
        if pattern.search(sample) and (name != "coming_soon" or len(visible_text) <= COMING_SOON_MAX_CHARS)
    ]


class PageHtmlInspector(html.parser.HTMLParser):
    """Lightweight stdlib HTML inspector for Layer A metadata & integrity checks."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.html_lang: str | None = None
        self.html_dir: str | None = None
        self.in_title = False
        self.title_parts: list[str] = []
        self.in_ignored_tag = 0
        self.visible_text_parts: list[str] = []
        self.viewport: str | None = None
        self.meta_description: str | None = None
        self.og_tags: set[str] = set()
        self.has_favicon = False
        self.img_total = 0
        self.img_with_alt = 0
        self.mixed_content_urls: list[str] = []
        self.has_contact_signal = False
        self.has_privacy_signal = False
        self._in_anchor = False
        self._anchor_text_parts: list[str] = []
        self._anchor_href: str = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if t == "html":
            if "lang" in attr_map and attr_map["lang"].strip():
                self.html_lang = attr_map["lang"].strip()
            if "dir" in attr_map and attr_map["dir"].strip():
                self.html_dir = attr_map["dir"].strip().lower()
        elif t == "body":
            if self.html_dir is None and attr_map.get("dir", "").strip():
                self.html_dir = attr_map["dir"].strip().lower()
        elif t == "title":
            self.in_title = True
        elif t in ("script", "style", "noscript", "template"):
            self.in_ignored_tag += 1
        elif t == "meta":
            name = attr_map.get("name", "").strip().lower()
            prop = attr_map.get("property", "").strip().lower()
            content = attr_map.get("content", "").strip()
            if name == "viewport" and content:
                self.viewport = content
            elif name == "description" and content:
                self.meta_description = content
            if prop.startswith("og:") and content:
                self.og_tags.add(prop)
        elif t == "link":
            rel = attr_map.get("rel", "").lower()
            href = attr_map.get("href", "").strip()
            if any(tok in rel.split() for tok in ("icon", "shortcut", "apple-touch-icon")) and href:
                self.has_favicon = True
            if "stylesheet" in rel and href.lower().startswith("http://"):
                self.mixed_content_urls.append(href)
        elif t == "img":
            self.img_total += 1
            if "alt" in attr_map:
                self.img_with_alt += 1
            src = attr_map.get("src", "").strip()
            if src.lower().startswith("http://"):
                self.mixed_content_urls.append(src)
        elif t in ("iframe", "embed", "source"):
            src = attr_map.get("src", "").strip()
            if src.lower().startswith("http://"):
                self.mixed_content_urls.append(src)
        elif t == "a":
            self._in_anchor = True
            self._anchor_text_parts = []
            self._anchor_href = attr_map.get("href", "").strip()
            if CONTACT_PATTERNS.search(self._anchor_href):
                self.has_contact_signal = True
            if PRIVACY_PATTERNS.search(self._anchor_href):
                self.has_privacy_signal = True

        if t == "script":
            src = attr_map.get("src", "").strip()
            if src.lower().startswith("http://"):
                self.mixed_content_urls.append(src)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t in ("script", "style", "noscript", "template") and self.in_ignored_tag > 0:
            self.in_ignored_tag -= 1
        elif t == "a" and self._in_anchor:
            text = " ".join(self._anchor_text_parts).strip()
            if CONTACT_PATTERNS.search(text):
                self.has_contact_signal = True
            if PRIVACY_PATTERNS.search(text):
                self.has_privacy_signal = True
            self._in_anchor = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        if self.in_ignored_tag == 0:
            cleaned = data.strip()
            if cleaned:
                self.visible_text_parts.append(cleaned)
                if self._in_anchor:
                    self._anchor_text_parts.append(cleaned)

    @property
    def title(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self.title_parts)).strip()

    @property
    def visible_text(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self.visible_text_parts)).strip()


def canonical_host(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    return re.sub(r"^www\.", "", host)


def is_gov_sy(host: str) -> bool:
    h = host.strip().lower().rstrip(".")
    return h == "gov.sy" or h.endswith(".gov.sy")


def registrable_domain(host: str) -> str:
    parts = [p for p in host.split(".") if p]
    if len(parts) >= 3 and parts[-2] in ("gov", "edu", "org", "com", "net", "mil") and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return host


def check_dns(host: str) -> bool:
    try:
        socket.getaddrinfo(host, None)
        return True
    except OSError:
        return False


def _connect_pinned_addresses(
    pinned_ips: list[str],
    port: int,
    timeout: float | None,
    source_address: tuple[str, int] | None = None,
) -> socket.socket:
    """Dial each pre-validated IP in order without performing another DNS lookup."""
    last_err: OSError | None = None
    for ip in pinned_ips:
        try:
            return socket.create_connection((ip, port), timeout=timeout, source_address=source_address)
        except OSError as exc:
            last_err = exc
    if last_err is not None:
        raise last_err
    raise OSError("No validated addresses available")


def check_tls(
    host: str,
    timeout: int,
    pinned_ips: list[str] | None = None,
) -> tuple[bool | None, str | None, str | None]:
    """Check TLS certificate validity and expiry date (YYYY-MM-DD), trying each validated IP in order."""
    ctx = ssl.create_default_context()
    targets = pinned_ips if pinned_ips else [host]
    last_os_err: OSError | None = None
    for connect_target in targets:
        try:
            with socket.create_connection((connect_target, 443), timeout=min(timeout, 10)) as sock:
                with ctx.wrap_socket(sock, server_hostname=host) as ssock:
                    cert = ssock.getpeercert()
                    not_after = cert.get("notAfter") if isinstance(cert, dict) else None
                    expires_str: str | None = None
                    if isinstance(not_after, str):
                        try:
                            parsed = dt.datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(
                                tzinfo=dt.timezone.utc
                            )
                            expires_str = parsed.date().isoformat()
                        except ValueError:
                            expires_str = None
                    return True, expires_str, None
        except ssl.SSLCertVerificationError as exc:
            return False, None, f"TLS certificate verification failed: {exc.verify_message}"
        except ssl.SSLError as exc:
            return False, None, f"TLS handshake error: {exc}"
        except OSError as exc:
            last_os_err = exc
    return None, None, f"TLS port 443 unreachable: {last_os_err}"


def resolve_public_url(url: str) -> tuple[bool, str | None, list[str]]:
    """Ensure URL uses http/https and every resolved IP is globally routable (SSRF/DNS-rebinding protection).

    Returns `(safe, reason, pinned_ips)` so callers can try every validated IP in order
    without performing a second DNS lookup.
    """
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return False, "Invalid URL", []
    if parsed.scheme.lower() not in ("http", "https"):
        return False, f"Disallowed scheme: {parsed.scheme}", []
    host = (parsed.hostname or "").strip().rstrip(".")
    if not host:
        return False, "Missing hostname", []
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError as exc:
        return False, f"DNS resolution failed: {exc}", []
    if not infos:
        return False, "DNS returned no addresses", []

    pinned_ips: list[str] = []
    seen_ips: set[str] = set()
    for info in infos:
        ip_str = info[4][0]
        try:
            ip_obj = ipaddress.ip_address(ip_str)
        except ValueError:
            return False, f"Unparseable IP: {ip_str}", []
        check_obj = ip_obj.ipv4_mapped if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None else ip_obj
        if (
            not check_obj.is_global
            or check_obj.is_private
            or check_obj.is_loopback
            or check_obj.is_link_local
            or check_obj.is_multicast
            or check_obj.is_reserved
            or check_obj.is_unspecified
        ):
            return False, f"Blocked non-public address ({ip_str})", []
        if ip_str not in seen_ips:
            seen_ips.add(ip_str)
            pinned_ips.append(ip_str)

    if not pinned_ips:
        return False, "DNS returned no usable addresses", []
    return True, None, pinned_ips


def is_public_url(url: str) -> tuple[bool, str | None]:
    """Ensure URL uses http/https and every resolved IP is globally routable (SSRF protection)."""
    safe, reason, _ = resolve_public_url(url)
    return safe, reason


class PinnedHTTPConnection(http.client.HTTPConnection):
    """HTTPConnection that dials pre-validated IPs in order while preserving the original Host header."""

    def __init__(
        self,
        host: str,
        port: int | None = None,
        timeout: float | None = socket._GLOBAL_DEFAULT_TIMEOUT,  # type: ignore[assignment]
        source_address: tuple[str, int] | None = None,
        blocksize: int = 8192,
        *,
        pinned_ips: list[str],
    ) -> None:
        super().__init__(host, port=port, timeout=timeout, source_address=source_address, blocksize=blocksize)
        self._pinned_ips = list(pinned_ips)

    def connect(self) -> None:
        self.sock = _connect_pinned_addresses(
            self._pinned_ips,
            self.port,
            self.timeout,
            self.source_address,
        )
        if self._tunnel_host:
            self._tunnel()


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    """HTTPSConnection that dials pre-validated IPs in order while validating TLS SNI/cert against the original hostname."""

    def __init__(
        self,
        host: str,
        port: int | None = None,
        *,
        timeout: float | None = socket._GLOBAL_DEFAULT_TIMEOUT,  # type: ignore[assignment]
        source_address: tuple[str, int] | None = None,
        context: ssl.SSLContext | None = None,
        blocksize: int = 8192,
        pinned_ips: list[str],
    ) -> None:
        super().__init__(
            host,
            port=port,
            timeout=timeout,
            source_address=source_address,
            context=context,
            blocksize=blocksize,
        )
        self._pinned_ips = list(pinned_ips)

    def connect(self) -> None:
        sock = _connect_pinned_addresses(
            self._pinned_ips,
            self.port,
            self.timeout,
            self.source_address,
        )
        if self._tunnel_host:
            self.sock = sock
            self._tunnel()
            server_hostname = self._tunnel_host
        else:
            server_hostname = self.host
        self.sock = self._context.wrap_socket(sock, server_hostname=server_hostname)


class PinnedHTTPHandler(urllib.request.HTTPHandler):
    def __init__(self, pinned_ips: list[str], debuglevel: int = 0) -> None:
        super().__init__(debuglevel=debuglevel)
        self._pinned_ips = list(pinned_ips)

    def http_open(self, req: urllib.request.Request) -> Any:
        pinned_ips = self._pinned_ips

        def _factory(host: str, **kwargs: Any) -> PinnedHTTPConnection:
            return PinnedHTTPConnection(host, pinned_ips=pinned_ips, **kwargs)

        return self.do_open(_factory, req)


class PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    def __init__(self, pinned_ips: list[str], context: ssl.SSLContext | None = None, debuglevel: int = 0) -> None:
        super().__init__(debuglevel=debuglevel, context=context)
        self._pinned_ips = list(pinned_ips)

    def https_open(self, req: urllib.request.Request) -> Any:
        pinned_ips = self._pinned_ips

        def _factory(host: str, **kwargs: Any) -> PinnedHTTPSConnection:
            return PinnedHTTPSConnection(host, pinned_ips=pinned_ips, **kwargs)

        return self.do_open(_factory, req, context=self._context)


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        return None


def _collect_headers(raw_headers: Any) -> dict[str, str]:
    collected: dict[str, str] = {}
    if not raw_headers:
        return collected
    for k, v in raw_headers.items():
        key = k.lower()
        if key in collected and key != "location":
            collected[key] = f"{collected[key]}, {v}"
        else:
            collected[key] = v
    return collected


def fetch_with_redirects(
    url: str,
    timeout: int,
    verify_tls: bool = True,
    max_redirects: int = 8,
) -> dict[str, Any]:
    """Fetch URL manually following up to `max_redirects` redirects and capturing TTFB + headers."""
    current = url
    chain: list[dict[str, Any]] = []
    ctx = ssl.create_default_context() if verify_tls else ssl._create_unverified_context()

    total_ttfb_ms: int | None = None
    last_status: int | None = None
    last_headers: dict[str, str] = {}
    body_bytes = b""
    error_kind: str | None = None
    error_message: str | None = None

    for _ in range(max_redirects + 1):
        safe, reason, pinned_ips = resolve_public_url(current)
        if not safe or not pinned_ips:
            error_kind = "ssrf_blocked"
            error_message = reason or "Blocked non-public target"
            break
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            NoRedirectHandler(),
            PinnedHTTPHandler(pinned_ips),
            PinnedHTTPSHandler(pinned_ips, context=ctx),
        )
        req = urllib.request.Request(
            current,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ar-SY,ar;q=0.9,en;q=0.5",
            },
        )
        t0 = time.monotonic()
        try:
            with opener.open(req, timeout=timeout) as resp:
                ttfb_ms = int((time.monotonic() - t0) * 1000)
                if total_ttfb_ms is None:
                    total_ttfb_ms = ttfb_ms
                last_status = resp.getcode()
                last_headers = _collect_headers(resp.headers)
                try:
                    body_bytes = resp.read(750_000)
                except http.client.IncompleteRead as inc:
                    body_bytes = inc.partial or b""
                chain.append({"url": current, "status": last_status})
                break
        except urllib.error.HTTPError as exc:
            ttfb_ms = int((time.monotonic() - t0) * 1000)
            if total_ttfb_ms is None:
                total_ttfb_ms = ttfb_ms
            last_status = exc.code
            last_headers = _collect_headers(exc.headers)
            chain.append({"url": current, "status": last_status})
            loc = last_headers.get("location")
            if last_status in (301, 302, 303, 307, 308) and loc:
                current = urllib.parse.urljoin(current, loc.strip())
                continue
            try:
                body_bytes = exc.read(250_000)
            except Exception:
                body_bytes = b""
            break
        except socket.timeout:
            error_kind = "timeout"
            error_message = "Connection timed out"
            break
        except urllib.error.URLError as exc:
            reason = exc.reason
            if isinstance(reason, socket.timeout) or "timed out" in str(reason).lower():
                error_kind = "timeout"
                error_message = str(reason)
            elif isinstance(reason, ssl.SSLError):
                error_kind = "ssl_error"
                error_message = str(reason)
            else:
                error_kind = "network_error"
                error_message = str(reason)
            break
        except OSError as exc:
            error_kind = "timeout" if "timed out" in str(exc).lower() else "network_error"
            error_message = str(exc)
            break
        except (http.client.HTTPException, Exception) as exc:
            error_kind = "network_error"
            error_message = str(exc)
            break

    return {
        "final_url": current,
        "http_status": last_status,
        "headers": last_headers,
        "body": body_bytes,
        "response_time_ms": total_ttfb_ms,
        "chain": chain,
        "error_kind": error_kind,
        "error_message": error_message,
    }


def probe_http_redirect(host: str, timeout: int) -> bool | None:
    """Check whether http://<host>/ redirects cleanly to https://."""
    res = fetch_with_redirects(f"http://{host}/", timeout=min(timeout, 8), verify_tls=False, max_redirects=3)
    if res["error_kind"] is not None:
        return None
    final_scheme = urllib.parse.urlparse(res["final_url"]).scheme.lower()
    return final_scheme == "https"


def load_axe_source(axe_path: str | None) -> str | None:
    candidates = []
    if axe_path:
        candidates.append(axe_path)
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    candidates.append(os.path.join(repo_root, "node_modules", "axe-core", "axe.min.js"))

    for path in candidates:
        if path and os.path.isfile(path):
            with open(path, encoding="utf-8") as fh:
                return fh.read()

    try:
        with urllib.request.urlopen(AXE_CDN, timeout=15) as resp:
            return resp.read().decode("utf-8")
    except Exception:
        return None


def run_layer_b_browser(url: str, timeout: int, axe_source: str | None) -> dict[str, Any]:
    """Run headless Chromium checks: computed RTL/lang, mobile overflow, broken images, axe-core."""
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        return {"ok": False, "error": f"Playwright unavailable: {exc}"}

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                ignore_https_errors=True,
                locale="ar-SY",
                viewport={"width": 1280, "height": 800},
                user_agent=USER_AGENT,
            )
            page = context.new_page()

            def _guard_route(route: Any) -> None:
                req_url = route.request.url
                if req_url.startswith(("data:", "blob:", "about:")):
                    route.continue_()
                    return
                ok, _ = is_public_url(req_url)
                if ok:
                    route.continue_()
                else:
                    route.abort("blockedbyclient")

            page.route("**/*", _guard_route)
            page.goto(url, wait_until="domcontentloaded", timeout=timeout * 1000)
            page.wait_for_timeout(1200)

            dom_info = page.evaluate(
                """() => {
                    const html = document.documentElement;
                    const body = document.body;
                    const dir = (html.getAttribute('dir') || (body && body.getAttribute('dir')) || getComputedStyle(html).direction || '').toLowerCase();
                    const lang = (html.getAttribute('lang') || '').trim();
                    const imgs = Array.from(document.querySelectorAll('img'));
                    const visibleImgs = imgs.filter(img => {
                        const rect = img.getBoundingClientRect();
                        return rect.width > 0 || rect.height > 0 || img.getAttribute('src');
                    });
                    const brokenImgs = visibleImgs.filter(img => img.complete && img.naturalWidth === 0).length;
                    return { dir, lang, imgCount: visibleImgs.length, brokenImgs };
                }"""
            )

            axe_violations_count: int | None = None
            axe_summary: dict[str, Any] | None = None

            if axe_source:
                try:
                    page.add_script_tag(content=axe_source)
                    axe_res = page.evaluate(
                        """async (tags) => {
                            if (typeof window.axe === 'undefined') return null;
                            return await window.axe.run(document, {
                                runOnly: { type: 'tag', values: tags },
                                resultTypes: ['violations']
                            });
                        }""",
                        AXE_TAGS,
                    )
                    if isinstance(axe_res, dict):
                        violations = axe_res.get("violations", [])
                        counts = {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}
                        top_rules = []
                        for v in violations:
                            impact = str(v.get("impact") or "moderate").lower()
                            if impact in counts:
                                counts[impact] += 1
                            top_rules.append(
                                {
                                    "id": str(v.get("id") or ""),
                                    "impact": impact,
                                    "nodes": len(v.get("nodes") or []),
                                    "help": str(v.get("help") or ""),
                                }
                            )
                        top_rules.sort(
                            key=lambda r: (
                                {"critical": 0, "serious": 1, "moderate": 2, "minor": 3}.get(r["impact"], 4),
                                -r["nodes"],
                            )
                        )
                        axe_violations_count = len(violations)
                        axe_summary = {
                            **counts,
                            "top_rules": top_rules[:8],
                        }
                except Exception:
                    pass

            # Mobile viewport check (390x844)
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(400)
            mobile_info = page.evaluate(
                """() => ({
                    scrollWidth: document.documentElement.scrollWidth,
                    innerWidth: window.innerWidth
                })"""
            )
            has_overflow = (mobile_info["scrollWidth"] - mobile_info["innerWidth"]) > 4

            browser.close()
            return {
                "ok": True,
                "dir": dom_info.get("dir"),
                "lang": dom_info.get("lang"),
                "img_count": dom_info.get("imgCount", 0),
                "broken_imgs": dom_info.get("brokenImgs", 0),
                "mobile_overflow": has_overflow,
                "mobile_scroll_width": mobile_info.get("scrollWidth"),
                "mobile_inner_width": mobile_info.get("innerWidth"),
                "axe_violations_count": axe_violations_count,
                "axe_summary": axe_summary,
            }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def decode_html(raw: bytes, headers: dict[str, str]) -> str:
    ct = headers.get("content-type", "")
    match = re.search(r"charset=([^\s;]+)", ct, re.I)
    encodings = [match.group(1).strip("\"'")] if match else []
    encodings.extend(["utf-8", "windows-1256", "iso-8859-1"])
    for enc in encodings:
        try:
            return raw.decode(enc, errors="strict")
        except Exception:
            continue
    return raw.decode("utf-8", errors="replace")


def scan_site(
    site: dict[str, Any],
    timeout: int,
    no_browser: bool,
    axe_source: str | None,
    vantage: str,
    run_month: str,
) -> dict[str, Any]:
    slug = str(site["slug"])
    url = str(site["url"]).strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url

    request_host = (urllib.parse.urlparse(url).hostname or "").strip().lower().rstrip(".")
    orig_host = canonical_host(url)
    gov_sy = is_gov_sy(orig_host)
    checked_at = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")

    rules: list[dict[str, Any]] = []
    soft_404_flags: list[str] = []
    notes: list[str] = []

    def add_rule(rule_id: str, status: str, detail: str | None = None, value: Any = None) -> None:
        item: dict[str, Any] = {"rule_id": rule_id, "status": status}
        if detail is not None:
            item["detail"] = detail
        if value is not None:
            item["value"] = value
        rules.append(item)

    # 1. Domain rule (always evaluable)
    add_rule(
        "id-gov-sy-domain",
        "pass" if gov_sy else "fail",
        "نطاق رسمي تحت .gov.sy" if gov_sy else f"النطاق الحالي ({orig_host}) لا ينتهي بـ .gov.sy",
        orig_host,
    )

    dns_ok = check_dns(request_host) if request_host else False
    if not dns_ok:
        add_rule("sec-tls-valid", "fail", "تعذر حل اسم النطاق عبر DNS")
        add_rule("cnt-real-content", "fail", "النطاق غير محلول عبر DNS")
        return {
            "slug": slug,
            "target_url": url,
            "run_month": run_month,
            "checked_at": checked_at,
            "vantage": vantage,
            "health_status": "down",
            "http_status": None,
            "final_url": url,
            "response_time_ms": None,
            "tls_valid": False,
            "tls_expires_at": None,
            "rule_results": rules,
            "axe_violations_count": None,
            "axe_summary": None,
            "soft_404_flags": ["dns_nxdomain"],
            "scanner_version": SCANNER_VERSION,
            "notes_ar": "تعذّر الوصول إلى النطاق بسبب فشل حل DNS.",
        }

    # SSRF guard on initial target before any TLS/HTTP connection
    public_ok, public_err, pinned_ips = resolve_public_url(url)
    if not public_ok or not pinned_ips:
        add_rule("sec-tls-valid", "fail", "تم رفض عنوان غير عام")
        add_rule("cnt-real-content", "fail", "عنوان الهدف غير مسموح به للفحص العام")
        return {
            "slug": slug,
            "target_url": url,
            "run_month": run_month,
            "checked_at": checked_at,
            "vantage": vantage,
            "health_status": "down",
            "http_status": None,
            "final_url": url,
            "response_time_ms": None,
            "tls_valid": False,
            "tls_expires_at": None,
            "rule_results": rules,
            "axe_violations_count": None,
            "axe_summary": None,
            "soft_404_flags": ["ssrf_blocked"],
            "scanner_version": SCANNER_VERSION,
            "notes_ar": f"تم حظر الفحص لأسباب أمنية: {public_err}",
        }

    # 2. TLS certificate check (using exact request_host, preserving www., pinned to validated IPs)
    tls_valid, tls_expires_at, tls_err = check_tls(request_host, timeout, pinned_ips=pinned_ips)

    # 3. HTTP fetch (verified first; if TLS invalid, retry unverified so we can still inspect content)
    fetch = fetch_with_redirects(url, timeout=timeout, verify_tls=True)
    if fetch["error_kind"] == "ssl_error":
        tls_valid = False
        fetch = fetch_with_redirects(url, timeout=timeout, verify_tls=False)

    # If HTTPS timed out or failed network on an http:// seed, fallback probe
    if fetch["error_kind"] is not None:
        is_timeout = fetch["error_kind"] == "timeout"
        if is_timeout and gov_sy:
            health_status = "geo_blocked"
            notes.append("انتهت مهلة الاتصال من خارج سوريا رغم حل DNS للنطاق الحكومي؛ يُحتمل وجود حجب جغرافي أو تصفية شبكية.")
        else:
            health_status = "down"
            notes.append("تعذّر الاتصال بالموقع.")

        add_rule(
            "sec-tls-valid",
            "pass" if tls_valid is True else ("fail" if tls_valid is False else "na"),
            tls_err or ("شهادة TLS صالحة" if tls_valid else "تعذر فحص الشهادة"),
            tls_expires_at,
        )
        add_rule("cnt-real-content", "fail", "لم يُعد الخادم استجابة قابلة للقراءة")

        return {
            "slug": slug,
            "target_url": url,
            "run_month": run_month,
            "checked_at": checked_at,
            "vantage": vantage,
            "health_status": health_status,
            "http_status": fetch["http_status"],
            "final_url": fetch["final_url"],
            "response_time_ms": fetch["response_time_ms"],
            "tls_valid": tls_valid,
            "tls_expires_at": tls_expires_at,
            "rule_results": rules,
            "axe_violations_count": None,
            "axe_summary": None,
            "soft_404_flags": [fetch["error_kind"]],
            "scanner_version": SCANNER_VERSION,
            "notes_ar": " ".join(notes) if notes else None,
        }

    http_status = fetch["http_status"]
    final_url = fetch["final_url"]
    headers = fetch["headers"]
    ttfb_ms = fetch["response_time_ms"]
    final_scheme = urllib.parse.urlparse(final_url).scheme.lower()
    final_host = canonical_host(final_url)

    # Parse HTML
    html_text = decode_html(fetch["body"], headers)
    inspector = PageHtmlInspector()
    try:
        inspector.feed(html_text)
    except Exception:
        pass

    # Cross-host redirect check
    same_family = registrable_domain(orig_host) == registrable_domain(final_host) or is_gov_sy(final_host)
    if not same_family:
        soft_404_flags.append(f"cross_host_redirect:{final_host}")

    # Soft-404 / default page / thin content detection
    visible_text = inspector.visible_text
    title_lower = inspector.title.lower()
    soft_404_flags.extend(page_flags(inspector.title, visible_text))

    if http_status is not None and 200 <= http_status < 300 and len(visible_text) < 80:
        soft_404_flags.append("thin_or_empty_body")

    # Classify overall health_status
    severe_soft_404 = any(
        f in soft_404_flags
        for f in ("default_plesk_page", "default_apache_page", "default_nginx_page", "directory_listing", "parked_domain", "soft_404_text", "coming_soon")
    ) or ("thin_or_empty_body" in soft_404_flags and len(html_text.strip()) < 600)

    if http_status is None or http_status >= 500:
        health_status = "down"
    elif http_status == 404 or http_status == 410:
        health_status = "soft_404"
        soft_404_flags.append(f"http_{http_status}")
    elif http_status in (401, 403, 429):
        health_status = "degraded"
        notes.append(f"أعاد الخادم رمز الحالة HTTP {http_status} (قد توجد حماية WAF أو تقييد وصول).")
    elif severe_soft_404:
        health_status = "soft_404"
    elif http_status >= 400:
        health_status = "degraded"
    elif tls_valid is False or not same_family or (ttfb_ms is not None and ttfb_ms > 5000):
        health_status = "degraded"
    else:
        health_status = "up"

    # Layer B (Playwright + axe-core)
    layer_b: dict[str, Any] = {"ok": False}
    if not no_browser and http_status is not None and 200 <= http_status < 400:
        layer_b = run_layer_b_browser(final_url, timeout=timeout, axe_source=axe_source)
        if not layer_b.get("ok") and layer_b.get("error"):
            notes.append(f"تعذّر تشغيل فحص المتصفح (الطبقة الثانية): {layer_b['error']}")

    # --- Emit all 24 automated rules ---

    # Axis 1: Identity & Domain
    http_redirects_https = probe_http_redirect(request_host, timeout) if final_scheme == "https" and request_host else False
    if final_scheme == "https" and http_redirects_https is True:
        add_rule("id-https-canonical", "pass", "يعمل الموقع عبر HTTPS مع تحويل تلقائي من HTTP", final_url)
    elif final_scheme == "https":
        add_rule("id-https-canonical", "warn", "يعمل عبر HTTPS لكن تعذّر تأكيد التحويل التلقائي من HTTP", final_url)
    else:
        add_rule("id-https-canonical", "fail", "الموقع لا يفرض بروتوكول HTTPS", final_url)

    valid_title = bool(inspector.title) and title_lower not in GENERIC_TITLES and len(inspector.title) >= 4
    add_rule(
        "id-valid-title",
        "pass" if valid_title else "fail",
        inspector.title[:140] if inspector.title else "لا يوجد وسم <title> صالح",
        inspector.title[:140] if inspector.title else None,
    )

    effective_lang = (layer_b.get("lang") or inspector.html_lang or "").strip().lower()
    if effective_lang == "ar" or effective_lang.startswith("ar-"):
        add_rule("id-arabic-lang", "pass", f"اللغة المعلنة: {effective_lang}", effective_lang)
    elif effective_lang:
        add_rule("id-arabic-lang", "warn", f"لغة الصفحة المعلنة ({effective_lang}) ليست العربية", effective_lang)
    else:
        add_rule("id-arabic-lang", "fail", "سمة lang مفقودة من وسم <html>")

    add_rule(
        "id-official-favicon",
        "pass" if inspector.has_favicon else "fail",
        "تم العثور على أيقونة موقع (Favicon)" if inspector.has_favicon else "لم يُعثر على وسم <link rel=\"icon\">",
        inspector.has_favicon,
    )

    add_rule(
        "id-no-cross-host-hijack",
        "pass" if same_family else "fail",
        f"النطاق النهائي متطابق ({final_host})" if same_family else f"تم التحويل إلى نطاق خارجي ({final_host})",
        final_host,
    )

    # Axis 2: Security & TLS
    if final_scheme == "https" and tls_valid is True:
        add_rule("sec-tls-valid", "pass", f"شهادة TLS صالحة (تنتهي {tls_expires_at or 'غير محدد'})", tls_expires_at)
    else:
        add_rule("sec-tls-valid", "fail", tls_err or "لا توجد شهادة TLS صالحة وموثوقة", tls_expires_at)

    hsts = headers.get("strict-transport-security", "")
    if final_scheme != "https":
        add_rule("sec-hsts-header", "fail", "ترويسة HSTS لا تُقبل عبر HTTP غير المشفّر")
    elif hsts and "max-age=" in hsts.lower():
        m = re.search(r"max-age=(\d+)", hsts, re.I)
        max_age = int(m.group(1)) if m else 0
        add_rule(
            "sec-hsts-header",
            "pass" if max_age >= 86400 else "warn",
            hsts[:160],
            max_age,
        )
    else:
        add_rule("sec-hsts-header", "fail", "ترويسة Strict-Transport-Security غير موجودة")

    xcto = headers.get("x-content-type-options", "").lower()
    xcto_tokens = [tok.strip() for tok in xcto.split(",") if tok.strip()]
    has_nosniff = "nosniff" in xcto_tokens
    add_rule(
        "sec-x-content-type-options",
        "pass" if has_nosniff else "fail",
        xcto or "الترويسة مفقودة",
        xcto or None,
    )

    xfo = headers.get("x-frame-options", "").strip()
    xfo_tokens = [tok.strip().upper() for tok in xfo.split(",") if tok.strip()]
    has_valid_xfo = any(tok in ("DENY", "SAMEORIGIN") for tok in xfo_tokens)
    csp = headers.get("content-security-policy", "")
    fa_match = re.search(r"(?:^|;)\s*frame-ancestors\s+([^;]+)", csp, re.I)
    fa_sources = fa_match.group(1).strip().lower().split() if fa_match else []
    has_valid_fa = bool(fa_sources) and "*" not in fa_sources
    has_frame_guard = has_valid_xfo or has_valid_fa
    add_rule(
        "sec-frame-protection",
        "pass" if has_frame_guard else "fail",
        (xfo if has_valid_xfo else ("frame-ancestors في CSP" if has_valid_fa else (xfo or "الترويسة مفقودة أو غير مقيّدة"))),
        bool(has_frame_guard),
    )

    add_rule(
        "sec-csp-header",
        "pass" if bool(csp) else "fail",
        "ترويسة Content-Security-Policy مفعّلة" if csp else "ترويسة Content-Security-Policy غير موجودة",
        bool(csp),
    )

    ref_pol = headers.get("referrer-policy", "").strip()
    valid_ref_tokens = {
        "no-referrer",
        "no-referrer-when-downgrade",
        "origin",
        "origin-when-cross-origin",
        "same-origin",
        "strict-origin",
        "strict-origin-when-cross-origin",
        "unsafe-url",
    }
    protective_ref_tokens = valid_ref_tokens - {"unsafe-url"}
    ref_candidates = [tok.strip().lower() for tok in ref_pol.split(",") if tok.strip().lower() in valid_ref_tokens]
    effective_ref = ref_candidates[-1] if ref_candidates else ""
    has_protective_ref = effective_ref in protective_ref_tokens
    add_rule(
        "sec-referrer-policy",
        "pass" if has_protective_ref else "fail",
        ref_pol[:120] if has_protective_ref else (f"سياسة غير محمية ({ref_pol[:80]})" if ref_pol else "ترويسة Referrer-Policy غير موجودة"),
        effective_ref or None,
    )

    if final_scheme != "https":
        add_rule("sec-no-mixed-content", "fail", "الصفحة نفسها تعمل عبر HTTP غير المشفّر")
    elif len(inspector.mixed_content_urls) == 0:
        add_rule("sec-no-mixed-content", "pass", "لا توجد موارد فرعية محمّلة عبر http://", 0)
    else:
        add_rule(
            "sec-no-mixed-content",
            "fail",
            f"تم رصد {len(inspector.mixed_content_urls)} رابط مورد غير مشفّر (http://)",
            len(inspector.mixed_content_urls),
        )

    # Axis 3: Design & Accessibility
    effective_dir = (layer_b.get("dir") or inspector.html_dir or "").strip().lower()
    add_rule(
        "a11y-rtl-dir",
        "pass" if effective_dir == "rtl" else "fail",
        f"اتجاه الصفحة: {effective_dir}" if effective_dir else "سمة dir=\"rtl\" غير معرّفة",
        effective_dir or None,
    )

    vp = (inspector.viewport or "").lower()
    if "width=device-width" in vp and "user-scalable=no" not in vp:
        add_rule("a11y-mobile-viewport", "pass", inspector.viewport, True)
    elif "width=device-width" in vp:
        add_rule("a11y-mobile-viewport", "warn", "يوجد viewport لكنه يعطّل التكبير (user-scalable=no)", inspector.viewport)
    else:
        add_rule("a11y-mobile-viewport", "fail", "وسم <meta name=\"viewport\"> مفقود أو غير متجاوب")

    if layer_b.get("ok"):
        overflow = bool(layer_b.get("mobile_overflow"))
        add_rule(
            "a11y-no-horizontal-overflow",
            "fail" if overflow else "pass",
            f"عرض المحتوى {layer_b.get('mobile_scroll_width')}px مقابل {layer_b.get('mobile_inner_width')}px على الهاتف",
            overflow,
        )
    else:
        add_rule("a11y-no-horizontal-overflow", "na", "يتطلب فحص المتصفح (الطبقة الثانية)")

    axe_count = layer_b.get("axe_violations_count") if layer_b.get("ok") else None
    axe_summary = layer_b.get("axe_summary") if layer_b.get("ok") else None
    if isinstance(axe_summary, dict):
        crit_ser = int(axe_summary.get("critical", 0)) + int(axe_summary.get("serious", 0))
        if crit_ser == 0:
            add_rule("a11y-axe-critical-serious", "pass", "صفر مخالفات حرجة أو خطيرة في axe-core", 0)
        elif crit_ser <= 3:
            add_rule("a11y-axe-critical-serious", "warn", f"تم رصد {crit_ser} مخالفات حرجة/خطيرة في axe-core", crit_ser)
        else:
            add_rule("a11y-axe-critical-serious", "fail", f"تم رصد {crit_ser} مخالفات حرجة/خطيرة في axe-core", crit_ser)
    else:
        add_rule("a11y-axe-critical-serious", "na", "يتطلب فحص المتصفح وaxe-core (الطبقة الثانية)")

    if inspector.img_total == 0:
        add_rule("a11y-image-alt-coverage", "na", "لا توجد عناصر <img> في الصفحة الرئيسية")
    else:
        ratio = inspector.img_with_alt / inspector.img_total
        pct = int(round(ratio * 100))
        status_alt = "pass" if ratio >= 0.9 else ("warn" if ratio >= 0.6 else "fail")
        add_rule(
            "a11y-image-alt-coverage",
            status_alt,
            f"نسبة الصور التي تملك سمة alt: {pct}% ({inspector.img_with_alt}/{inspector.img_total})",
            pct,
        )

    if layer_b.get("ok"):
        broken = int(layer_b.get("broken_imgs", 0))
        add_rule(
            "a11y-no-broken-images",
            "pass" if broken == 0 else "fail",
            "جميع الصور محمّلة بنجاح" if broken == 0 else f"تم رصد {broken} صورة مكسورة",
            broken,
        )
    else:
        add_rule("a11y-no-broken-images", "na", "يتطلب فحص المتصفح (الطبقة الثانية)")

    if ttfb_ms is None:
        add_rule("a11y-fast-ttfb", "na", "لم يُقَس زمن الاستجابة")
    elif ttfb_ms <= 1500:
        add_rule("a11y-fast-ttfb", "pass", f"زمن الاستجابة الأولي: {ttfb_ms} مللي ثانية", ttfb_ms)
    elif ttfb_ms <= 3500:
        add_rule("a11y-fast-ttfb", "warn", f"زمن استجابة متوسط: {ttfb_ms} مللي ثانية", ttfb_ms)
    else:
        add_rule("a11y-fast-ttfb", "fail", f"استجابة بطيئة: {ttfb_ms} مللي ثانية", ttfb_ms)

    # Axis 4: Content, Services & Transparency
    if health_status == "soft_404" or severe_soft_404:
        add_rule(
            "cnt-real-content",
            "fail",
            "تم رصد مؤشرات صفحة فارغة أو خطأ وهمي",
            False,
        )
    elif http_status is not None and 200 <= http_status < 300 and len(visible_text) >= 150:
        add_rule("cnt-real-content", "pass", f"محتوى نصي فعلي ({len(visible_text)} حرفاً)", len(visible_text))
    else:
        add_rule("cnt-real-content", "warn", f"محتوى محدود أو حالة HTTP {http_status}", len(visible_text))

    has_desc = bool(inspector.meta_description and len(inspector.meta_description) >= 20)
    has_og = "og:title" in inspector.og_tags or "og:description" in inspector.og_tags
    if has_desc and has_og:
        add_rule("cnt-meta-description-og", "pass", "يتوفر وصف meta description ووسوم Open Graph", True)
    elif has_desc or has_og:
        add_rule("cnt-meta-description-og", "warn", "يتوفر جزء من البيانات الوصفية فقط (description أو Open Graph)", True)
    else:
        add_rule("cnt-meta-description-og", "fail", "وسم meta description ووسوم Open Graph مفقودة", False)

    has_contact = inspector.has_contact_signal or bool(CONTACT_PATTERNS.search(visible_text))
    add_rule(
        "cnt-contact-complaints",
        "pass" if has_contact else "fail",
        "تم رصد رابط أو معلومات تواصل/شكاوى" if has_contact else "لم يُرصد رابط واضح للتواصل أو الشكاوى",
        has_contact,
    )

    has_privacy = inspector.has_privacy_signal or bool(PRIVACY_PATTERNS.search(visible_text))
    add_rule(
        "cnt-privacy-terms",
        "pass" if has_privacy else "fail",
        "تم رصد رابط سياسة الخصوصية أو الشروط" if has_privacy else "لم يُرصد رابط لسياسة الخصوصية أو شروط الاستخدام",
        has_privacy,
    )

    return {
        "slug": slug,
        "target_url": url,
        "run_month": run_month,
        "checked_at": checked_at,
        "vantage": vantage,
        "health_status": health_status,
        "http_status": http_status,
        "final_url": final_url,
        "response_time_ms": ttfb_ms,
        "tls_valid": tls_valid,
        "tls_expires_at": tls_expires_at,
        "rule_results": rules,
        "axe_violations_count": axe_count,
        "axe_summary": axe_summary,
        "soft_404_flags": soft_404_flags,
        "scanner_version": SCANNER_VERSION,
        "notes_ar": " ".join(notes) if notes else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Syrian Zone /gov-web monthly two-layer website scanner.")
    parser.add_argument("--input", help="JSON file containing list of {slug, url} targets.")
    parser.add_argument("--url", help="Single target URL to scan.")
    parser.add_argument("--slug", help="Slug for single target URL scan.")
    parser.add_argument("--no-browser", action="store_true", help="Skip Layer B (Playwright + axe-core).")
    parser.add_argument("--concurrency", type=int, default=8, help="Concurrent workers for Layer A/B.")
    parser.add_argument("--timeout", type=int, default=15, help="Per-site network timeout in seconds.")
    parser.add_argument("--axe", help="Optional local path to axe.min.js.")
    parser.add_argument("--vantage", default="external", choices=["external", "syria", "combined"])
    parser.add_argument("--run-month", default=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m"))
    parser.add_argument("--out", help="Write JSON array output to file instead of stdout.")

    args = parser.parse_args()

    targets: list[dict[str, Any]] = []
    if args.input:
        with open(args.input, encoding="utf-8") as fh:
            loaded = json.load(fh)
            if isinstance(loaded, list):
                targets = loaded
    elif args.url and args.slug:
        targets = [{"slug": args.slug, "url": args.url}]
    else:
        parser.error("Provide either --input <file.json> or both --url and --slug.")

    axe_source: str | None = None
    if not args.no_browser:
        axe_source = load_axe_source(args.axe)

    max_workers = max(1, min(args.concurrency, len(targets) or 1))
    results: list[dict[str, Any]] = []

    if max_workers == 1 or len(targets) <= 1:
        for t in targets:
            results.append(scan_site(t, args.timeout, args.no_browser, axe_source, args.vantage, args.run_month))
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = [
                pool.submit(scan_site, t, args.timeout, args.no_browser, axe_source, args.vantage, args.run_month)
                for t in targets
            ]
            for fut in concurrent.futures.as_completed(futures):
                results.append(fut.result())

    # Preserve input order
    order_index = {str(t["slug"]): i for i, t in enumerate(targets)}
    results.sort(key=lambda r: order_index.get(str(r.get("slug")), 999999))

    output_json = json.dumps(results, ensure_ascii=False, indent=2)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(output_json)
    else:
        print(output_json)

    return 0


if __name__ == "__main__":
    sys.exit(main())
