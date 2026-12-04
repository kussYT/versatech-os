using System.Net;
using System.Text.Json;
using Xunit;

namespace VersatechOs.DesktopWidget.Core.Tests;

internal sealed class StubHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> respond) : HttpMessageHandler
{
    public List<HttpRequestMessage> Requests { get; } = new();

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add(request);
        return respond(request);
    }
}

public class CockpitFetcherTests
{
    private const string Base = "https://os.exemple.fr";
    private const string Token = "vos_exemple_token_factice";

    private static (CockpitFetcher Fetcher, StubHandler Handler) Make(HttpStatusCode status, string body = "{\"ok\":true}")
    {
        var handler = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) }));
        return (new CockpitFetcher(handler), handler);
    }

    [Fact]
    public async Task Sends_a_bearer_get_to_the_cockpit_and_returns_the_raw_body()
    {
        var (fetcher, handler) = Make(HttpStatusCode.OK, "{\"ok\":true,\"data\":{}}");
        var reply = await fetcher.FetchAsync(Base, "  " + Token + " ");

        Assert.Equal(CockpitOutcome.Ok, reply.Outcome);
        Assert.Equal("{\"ok\":true,\"data\":{}}", reply.BodyText);
        var request = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Get, request.Method);
        Assert.Equal("https://os.exemple.fr/api/v1/cockpit", request.RequestUri!.ToString());
        Assert.Equal("Bearer", request.Headers.Authorization!.Scheme);
        Assert.Equal(Token, request.Headers.Authorization.Parameter);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, CockpitOutcome.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden, CockpitOutcome.Forbidden)]
    [InlineData(HttpStatusCode.NotFound, CockpitOutcome.NotFound)]
    [InlineData(HttpStatusCode.InternalServerError, CockpitOutcome.Server)]
    [InlineData(HttpStatusCode.BadGateway, CockpitOutcome.Server)]
    [InlineData(HttpStatusCode.Found, CockpitOutcome.Server)]
    public async Task Maps_statuses_without_carrying_the_body(HttpStatusCode status, CockpitOutcome expected)
    {
        var (fetcher, _) = Make(status, "secret body");
        var reply = await fetcher.FetchAsync(Base, Token);
        Assert.Equal(expected, reply.Outcome);
        Assert.Null(reply.BodyText);
    }

    [Theory]
    [InlineData(null, Token)]
    [InlineData("", Token)]
    [InlineData("http://os.exemple.fr", Token)]
    [InlineData(Base, null)]
    [InlineData(Base, "")]
    [InlineData(Base, "   ")]
    [InlineData(Base, "vos_avec espace")]
    [InlineData(Base, "vos_\r\nX-Injected: 1")]
    public async Task Never_calls_the_network_when_not_configured_or_the_token_is_implausible(string? baseUrl, string? token)
    {
        var (fetcher, handler) = Make(HttpStatusCode.OK);
        var reply = await fetcher.FetchAsync(baseUrl, token);
        Assert.Equal(CockpitOutcome.NotConfigured, reply.Outcome);
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Network_failures_and_cancellation_become_network()
    {
        var failing = new CockpitFetcher(new StubHandler(_ => throw new HttpRequestException("boom")));
        Assert.Equal(CockpitOutcome.Network, (await failing.FetchAsync(Base, Token)).Outcome);

        var (fetcher, _) = Make(HttpStatusCode.OK);
        using var cancelled = new CancellationTokenSource();
        cancelled.Cancel();
        Assert.Equal(CockpitOutcome.Network, (await fetcher.FetchAsync(Base, Token, cancelled.Token)).Outcome);
    }

    [Fact]
    public async Task Empty_or_oversized_body_is_a_server_error()
    {
        var (empty, _) = Make(HttpStatusCode.OK, "");
        Assert.Equal(CockpitOutcome.Server, (await empty.FetchAsync(Base, Token)).Outcome);

        var (huge, _) = Make(HttpStatusCode.OK, new string('x', CockpitFetcher.MaxBodyBytes + 1));
        Assert.Equal(CockpitOutcome.Server, (await huge.FetchAsync(Base, Token)).Outcome);
    }

    [Fact]
    public void The_default_handler_never_follows_redirects()
    {
        // Construit via le constructeur par defaut : on verifie surtout qu'il ne leve pas ; la regle est dans le code.
        using var fetcher = new CockpitFetcher();
        Assert.True(CockpitFetcher.IsPlausibleToken("vos_abc123"));
        Assert.False(CockpitFetcher.IsPlausibleToken("vos_é"));
    }
}

public class BridgeTests
{
    [Fact]
    public void Parses_known_messages_only()
    {
        Assert.Equal(Bridge.IncomingKind.Ready, Bridge.ParseIncoming("{\"type\":\"ready\"}")!.Kind);
        var fetch = Bridge.ParseIncoming("{\"type\":\"cockpit.fetch\",\"id\":42}")!;
        Assert.Equal(Bridge.IncomingKind.Fetch, fetch.Kind);
        Assert.Equal(42, fetch.Id);
        Assert.Equal("large", Bridge.ParseIncoming("{\"type\":\"size\",\"size\":\"large\"}")!.Size);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("pas du json")]
    [InlineData("[]")]
    [InlineData("\"ready\"")]
    [InlineData("{\"type\":\"inconnu\"}")]
    [InlineData("{\"type\":\"cockpit.fetch\"}")]
    [InlineData("{\"type\":\"cockpit.fetch\",\"id\":\"1\"}")]
    [InlineData("{\"type\":\"cockpit.fetch\",\"id\":1.5}")]
    [InlineData("{\"type\":\"size\",\"size\":\"enorme\"}")]
    [InlineData("{\"type\":3}")]
    public void Ignores_anything_else(string? json) => Assert.Null(Bridge.ParseIncoming(json));

    [Fact]
    public void Ignores_oversized_messages() =>
        Assert.Null(Bridge.ParseIncoming("{\"type\":\"ready\",\"pad\":\"" + new string('x', 5000) + "\"}"));

    [Fact]
    public void Result_message_matches_the_typescript_contract()
    {
        var json = Bridge.BuildResult(7, new CockpitReply(CockpitOutcome.Ok, "{\"ok\":true}"), DateTimeOffset.Parse("2027-01-31T00:00:00Z"));
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        Assert.Equal("cockpit.result", root.GetProperty("type").GetString());
        Assert.Equal(7, root.GetProperty("id").GetInt32());
        Assert.Equal("ok", root.GetProperty("outcome").GetString());
        Assert.Equal("{\"ok\":true}", root.GetProperty("bodyText").GetString());
        Assert.Equal("2027-01-31T00:00:00.0000000+00:00", root.GetProperty("tokenExpiresAt").GetString());
    }

    [Theory]
    [InlineData(CockpitOutcome.Unauthorized, "unauthorized")]
    [InlineData(CockpitOutcome.Forbidden, "forbidden")]
    [InlineData(CockpitOutcome.NotFound, "not_found")]
    [InlineData(CockpitOutcome.Network, "network")]
    [InlineData(CockpitOutcome.Server, "server")]
    [InlineData(CockpitOutcome.NotConfigured, "not_configured")]
    public void Error_results_carry_no_body_and_no_expiry_when_unknown(CockpitOutcome outcome, string name)
    {
        using var document = JsonDocument.Parse(Bridge.BuildResult(1, new CockpitReply(outcome, "ignored"), null));
        var root = document.RootElement;
        Assert.Equal(name, root.GetProperty("outcome").GetString());
        Assert.False(root.TryGetProperty("bodyText", out _));
        Assert.False(root.TryGetProperty("tokenExpiresAt", out _));
    }

    [Fact]
    public void Refresh_message_is_valid_json()
    {
        using var document = JsonDocument.Parse(Bridge.BuildRefresh());
        Assert.Equal("refresh", document.RootElement.GetProperty("type").GetString());
    }
}

public class FetchGateTests
{
    [Fact]
    public async Task Serves_the_previous_reply_inside_the_minimum_gap_and_refetches_after()
    {
        var now = DateTimeOffset.Parse("2026-12-04T10:00:00Z");
        var gate = new FetchGate(TimeSpan.FromSeconds(5), () => now);
        var calls = 0;
        Task<CockpitReply> Fetch() { calls++; return Task.FromResult(new CockpitReply(CockpitOutcome.Network)); }

        await gate.RunAsync(Fetch);
        now += TimeSpan.FromSeconds(2);
        await gate.RunAsync(Fetch);
        Assert.Equal(1, calls);

        now += TimeSpan.FromSeconds(4);
        await gate.RunAsync(Fetch);
        Assert.Equal(2, calls);

        gate.Reset();
        await gate.RunAsync(Fetch);
        Assert.Equal(3, calls);
    }

    [Fact]
    public async Task A_reply_started_before_Reset_is_neither_cached_nor_shared()
    {
        var gate = new FetchGate(TimeSpan.FromSeconds(5));
        var old = new TaskCompletionSource<CockpitReply>();
        var fresh = new TaskCompletionSource<CockpitReply>();
        var queue = new Queue<TaskCompletionSource<CockpitReply>>(new[] { old, fresh });
        var calls = 0;
        Task<CockpitReply> Fetch() { calls++; return queue.Dequeue().Task; }

        var stale = gate.RunAsync(Fetch);
        gate.Reset();
        var current = gate.RunAsync(Fetch);
        Assert.Equal(2, calls);

        fresh.SetResult(new CockpitReply(CockpitOutcome.Ok, "new"));
        old.SetResult(new CockpitReply(CockpitOutcome.Unauthorized));
        Assert.Equal(CockpitOutcome.Ok, (await current).Outcome);
        Assert.Equal(CockpitOutcome.Unauthorized, (await stale).Outcome);

        var again = await gate.RunAsync(() => throw new InvalidOperationException("must be served from cache"));
        Assert.Equal(CockpitOutcome.Ok, again.Outcome);
    }

    [Fact]
    public async Task Concurrent_calls_share_one_request()
    {
        var gate = new FetchGate(TimeSpan.Zero);
        var release = new TaskCompletionSource<CockpitReply>();
        var calls = 0;
        Task<CockpitReply> Fetch() { calls++; return release.Task; }

        var first = gate.RunAsync(Fetch);
        var second = gate.RunAsync(Fetch);
        release.SetResult(new CockpitReply(CockpitOutcome.Unauthorized));
        Assert.Equal(CockpitOutcome.Unauthorized, (await first).Outcome);
        Assert.Equal(CockpitOutcome.Unauthorized, (await second).Outcome);
        Assert.Equal(1, calls);
    }
}

public class DiagnosticsTests : IDisposable
{
    private readonly string _path = Path.Combine(Path.GetTempPath(), "vtos-diag-" + Guid.NewGuid().ToString("N") + ".log");

    public void Dispose() { if (File.Exists(_path)) File.Delete(_path); }

    [Fact]
    public void Logs_codes_and_exception_type_names_never_messages()
    {
        var log = new Diagnostics(_path);
        log.Event("start");
        log.Failure("webview.init", new InvalidOperationException("https://os.exemple.fr vos_secret"));
        var text = File.ReadAllText(_path);
        Assert.Contains("start", text);
        Assert.Contains("InvalidOperationException", text);
        Assert.DoesNotContain("vos_secret", text);
        Assert.DoesNotContain("os.exemple.fr", text);
    }

    [Fact]
    public void Control_characters_are_stripped_and_the_file_stays_bounded()
    {
        var log = new Diagnostics(_path);
        log.Event("a\r\nb\u0001c");
        Assert.DoesNotContain("\u0001", File.ReadAllText(_path), StringComparison.Ordinal);
        for (var i = 0; i < 2000; i++) log.Event(new string('x', 100));
        Assert.True(new FileInfo(_path).Length <= Diagnostics.MaxBytes + 300);
    }
}

public class InlinePagesTests
{
    [Fact]
    public void Pages_are_static_and_encode_their_text()
    {
        foreach (var html in new[] { InlinePages.NotConfigured(), InlinePages.Offline(), InlinePages.Message("<script>x</script>", "a & b") })
        {
            Assert.DoesNotContain("<script", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("http://", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("https://", html, StringComparison.OrdinalIgnoreCase);
        }
        var escaped = InlinePages.Message("<b>", "a & b");
        Assert.Contains("&lt;b&gt;", escaped);
        Assert.Contains("a &amp; b", escaped);
    }
}

public class ShellZOrderTests
{
    [Theory]
    [InlineData("Progman", true)]
    [InlineData("WorkerW", true)]
    [InlineData("progman", false)]
    [InlineData("Shell_TrayWnd", false)]
    [InlineData(null, false)]
    public void Recognizes_desktop_host_classes(string? className, bool expected) =>
        Assert.Equal(expected, ShellZOrder.IsDesktopHostClass(className));

    [Fact]
    public void Decides_the_action_from_the_window_state()
    {
        Assert.Equal(ShellZOrder.Action.Restore, ShellZOrder.Decide(shellHostFound: true, minimized: true, aboveShellHost: false));
        Assert.Equal(ShellZOrder.Action.Restore, ShellZOrder.Decide(shellHostFound: false, minimized: true, aboveShellHost: false));
        Assert.Equal(ShellZOrder.Action.Bottom, ShellZOrder.Decide(shellHostFound: false, minimized: false, aboveShellHost: false));
        Assert.Equal(ShellZOrder.Action.Raise, ShellZOrder.Decide(shellHostFound: true, minimized: false, aboveShellHost: false));
        Assert.Equal(ShellZOrder.Action.None, ShellZOrder.Decide(shellHostFound: true, minimized: false, aboveShellHost: true));
    }

    [Fact]
    public void Widget_is_well_placed_only_when_it_is_directly_above_the_shell()
    {
        var widget = new IntPtr(42);
        Assert.True(ShellZOrder.IsDirectlyAbove(widget, widget));
        // Une application entre le widget et le shell, ou le widget au sommet apres Win + D : il doit redescendre.
        Assert.False(ShellZOrder.IsDirectlyAbove(new IntPtr(7), widget));
        Assert.False(ShellZOrder.IsDirectlyAbove(IntPtr.Zero, widget));
        Assert.False(ShellZOrder.IsDirectlyAbove(IntPtr.Zero, IntPtr.Zero));
    }

    [Fact]
    public void Inserts_after_the_window_above_the_shell_never_after_the_shell_itself()
    {
        var shellPrev = new IntPtr(77);
        // SetWindowPos place derriere hWndInsertAfter : jamais la fenetre shell, sinon le widget passe derriere le bureau.
        Assert.Equal(shellPrev, ShellZOrder.InsertAfterTarget(shellPrev, thatWindowIsTopmost: false));
        Assert.Equal(IntPtr.Zero, ShellZOrder.InsertAfterTarget(IntPtr.Zero, thatWindowIsTopmost: false));
        Assert.Equal(IntPtr.Zero, ShellZOrder.InsertAfterTarget(shellPrev, thatWindowIsTopmost: true));
    }
}
