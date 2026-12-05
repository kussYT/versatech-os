import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { BRIDGE_TYPES } from "../../shared/host-bridge";

// Garde-fous lisibles sous Linux : le code Windows ne peut pas y etre execute (lot W-5),
// mais les contrats qui le lient au reste du depot, eux, peuvent etre verifies.
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "src");

function sources(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "bin" || name === "obj") return [];
    if (statSync(path).isDirectory()) return sources(path, ext);
    return ext.some((e) => name.endsWith(e)) ? [path] : [];
  });
}

const csFiles = sources(src, [".cs"]);
const rel = (path: string) => relative(src, path).split("\\").join("/");
const read = (path: string) => readFileSync(path, "utf8");
const filesContaining = (needle: RegExp) =>
  csFiles.filter((file) => needle.test(read(file))).map(rel).sort();

describe("desktop window (W-5) invariants", () => {
  test("C# bridge constants match shared/host-bridge.ts", () => {
    const bridge = read(join(src, "Core", "Bridge.cs"));
    const constants = new Map(
      [...bridge.matchAll(/public const string (Type\w+) = "([^"]+)";/g)].map((m) => [m[1], m[2]]),
    );
    assert.equal(constants.get("TypeReady"), BRIDGE_TYPES.ready);
    assert.equal(constants.get("TypeFetch"), BRIDGE_TYPES.fetch);
    assert.equal(constants.get("TypeSize"), BRIDGE_TYPES.size);
    assert.equal(constants.get("TypeResult"), BRIDGE_TYPES.result);
    assert.equal(constants.get("TypeRefresh"), BRIDGE_TYPES.refresh);
    assert.equal(constants.size, Object.keys(BRIDGE_TYPES).length);
  });

  test("host page and API paths match the web routes", () => {
    const baseUrl = read(join(src, "Core", "BaseUrl.cs"));
    assert.match(baseUrl, /HostPagePath = "\/widget\/host"/);
    assert.match(baseUrl, /CockpitPath = "\/api\/v1\/cockpit"/);
    assert.match(baseUrl, /SuggestedProductionBaseUrl = "https:\/\/os\.versatech-dev\.fr"/);
    const page = readFileSync(join(here, "..", "..", "..", "..", "src", "app", "widget", "host", "page.tsx"), "utf8");
    assert.match(page, /source="host"/);
  });

  test("the Credential Manager target is the ADR-016 one, everywhere", () => {
    const target = "VersatechOS/ApiAccessToken";
    assert.match(read(join(src, "Platform", "WindowsTokenStore.cs")), new RegExp(`Target = "${target}"`));
    for (const doc of [
      join(here, "README.md"),
      join(here, "install.ps1"),
      join(here, "..", "README.md"),
      join(here, "..", "..", "..", "..", "docs", "ADR-016-DESKTOP-WIDGETS.md"),
    ]) {
      assert.ok(read(doc).includes(target), `${doc} should name ${target}`);
    }
  });

  test("the bearer header lives in exactly one file", () => {
    assert.deepEqual(filesContaining(/Headers\.Authorization|"Authorization"/), ["Core/CockpitFetcher.cs"]);
  });

  test("the token store is read only by the window host and the Windows implementation", () => {
    assert.deepEqual(filesContaining(/new WindowsTokenStore\(/), ["App.xaml.cs"]);
  });

  test("settings and log never carry a token field", () => {
    const settings = read(join(src, "Core", "AppSettings.cs"));
    const record = settings.slice(settings.indexOf("public sealed record AppSettings"));
    assert.doesNotMatch(record.slice(0, record.indexOf("{")), /token(?!ExpiresAt)/i);
    assert.doesNotMatch(record.slice(0, 600), /\b(string|SecureString)\??\s+(Token|Secret|Password)\b/i);
    const diagnostics = read(join(src, "Core", "Diagnostics.cs"));
    assert.doesNotMatch(diagnostics, /\.Message\b/, "never log exception messages (they can embed URLs)");
  });

  test("the window stays just above the desktop shell and survives Show Desktop (Win+D)", () => {
    const layer = read(join(src, "Platform", "DesktopLayer.cs"));
    assert.match(layer, /WM_WINDOWPOSCHANGING/);
    assert.match(layer, /GetWindow\(shell, NativeMethods\.GW_HWNDPREV\)/);
    // SetWindowPos place DERRIERE hWndInsertAfter : ne jamais passer la fenetre shell elle-meme.
    assert.doesNotMatch(layer, /hwndInsertAfter = shell\b/);
    assert.doesNotMatch(layer, /SetZOrder\(shell\)/);
    assert.match(layer, /EVENT_SYSTEM_FOREGROUND/);
    assert.match(layer, /TaskbarCreated/);
    assert.match(layer, /WS_EX_TOOLWINDOW \| NativeMethods\.WS_EX_NOACTIVATE/);
    assert.match(read(join(src, "Core", "ShellZOrder.cs")), /DefViewClass = "SHELLDLL_DefView"/);
    assert.match(read(join(src, "Platform", "NativeMethods.cs")), /HWND_BOTTOM = new\(1\)/);
    assert.match(read(join(src, "MainWindow.xaml")), /ShowActivated="False"/);
    assert.match(read(join(src, "MainWindow.xaml")), /ShowInTaskbar="False"/);
  });

  test("only the main window may open an external process", () => {
    assert.deepEqual(filesContaining(/Process\.Start\(/), ["MainWindow.xaml.cs"]);
  });

  test("the page never receives script from the host and permissions are denied", () => {
    const main = read(join(src, "MainWindow.xaml.cs"));
    assert.doesNotMatch(main, /ExecuteScriptAsync|AddScriptToExecuteOnDocumentCreated/);
    assert.match(main, /PermissionRequested/);
    assert.match(main, /DownloadStarting/);
    assert.match(main, /AreDevToolsEnabled\s*=\s*false/);
  });

  test("the project targets Windows only and pins the WebView2 package", () => {
    const project = read(join(src, "VersatechOs.DesktopWidget.csproj"));
    assert.match(project, /<TargetFramework>net8\.0-windows<\/TargetFramework>/);
    assert.match(project, /Microsoft\.Web\.WebView2" Version="\d+\.\d+\.\d+\.\d+"/);
  });

  test("acrylic tint stays light and WebView2 background is transparent", () => {
    assert.match(read(join(src, "Platform", "WindowBackdrop.cs")), /alpha = 0x33/);
    assert.match(read(join(src, "MainWindow.xaml.cs")), /DefaultBackgroundColor = System\.Drawing\.Color\.Transparent/);
  });

  test("scripts are ASCII only and use CRLF (PowerShell 5.1 reads BOM-less files as ANSI)", () => {
    for (const script of [
      join(here, "install.ps1"),
      join(here, "..", "autostart", "install-autostart.ps1"),
    ]) {
      const text = readFileSync(script, "latin1");
      assert.doesNotMatch(text, /[^\x00-\x7f]/, `${script} must be ASCII`);
      assert.doesNotMatch(text.replace(/\r\n/g, ""), /[\r\n]/, `${script} must use CRLF only`);
    }
  });

  test("autostart script keeps the PWA default and adds a native mode", () => {
    const script = read(join(here, "..", "autostart", "install-autostart.ps1"));
    assert.match(script, /\$Mode = 'Pwa'/);
    assert.match(script, /ValidateSet\('Pwa', 'Native'\)/);
    assert.match(script, /Widget bureau\.lnk/);
  });
});
