using Xunit;

namespace VersatechOs.DesktopWidget.Core.Tests;

public class BaseUrlTests
{
    [Theory]
    [InlineData("https://os.exemple.fr", "https://os.exemple.fr")]
    [InlineData("  https://os.exemple.fr/  ", "https://os.exemple.fr")]
    [InlineData("https://os.exemple.fr:8443", "https://os.exemple.fr:8443")]
    [InlineData("http://localhost:3000", "http://localhost:3000")]
    [InlineData("http://127.0.0.1:3000/", "http://127.0.0.1:3000")]
    public void Accepts_origin_only(string input, string expected) => Assert.Equal(expected, BaseUrl.Normalize(input));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("os.exemple.fr")]
    [InlineData("http://os.exemple.fr")]
    [InlineData("ftp://os.exemple.fr")]
    [InlineData("https://user:pass@os.exemple.fr")]
    [InlineData("https://os.exemple.fr/projets")]
    [InlineData("https://os.exemple.fr/?x=1")]
    [InlineData("https://os.exemple.fr/#frag")]
    [InlineData("javascript:alert(1)")]
    public void Rejects_everything_else(string? input) => Assert.Null(BaseUrl.Normalize(input));

    [Fact]
    public void Host_page_forces_a_known_format()
    {
        Assert.Equal("https://os.exemple.fr/widget/host?format=large", BaseUrl.HostPage("https://os.exemple.fr", "large").ToString());
        Assert.Equal("https://os.exemple.fr/widget/host?format=medium", BaseUrl.HostPage("https://os.exemple.fr", "x&evil=1").ToString());
    }

    [Fact]
    public void Suggested_production_base_url_is_a_valid_origin()
    {
        Assert.Equal(
            "https://os.versatech-dev.fr",
            BaseUrl.Normalize(BaseUrl.SuggestedProductionBaseUrl));
        Assert.Equal(
            "https://os.versatech-dev.fr/widget/host?format=medium",
            BaseUrl.HostPage(BaseUrl.SuggestedProductionBaseUrl, "medium").ToString());
    }
}

public class LinkPolicyTests
{
    private const string Base = "https://os.exemple.fr";

    [Theory]
    [InlineData("https://os.exemple.fr/widget/host?format=medium", true)]
    [InlineData("https://os.exemple.fr/widget/host/", true)]
    [InlineData("about:blank", true)]
    [InlineData("data:text/html;charset=utf-8,%3Cp%3Ehors%20ligne", true)]
    [InlineData("https://os.exemple.fr/projets/abc", false)]
    [InlineData("https://os.exemple.fr/widget", false)]
    [InlineData("https://evil.example/widget/host", false)]
    [InlineData("http://os.exemple.fr/widget/host", false)]
    [InlineData("https://os.exemple.fr:8443/widget/host", false)]
    [InlineData("file:///C:/Windows/win.ini", false)]
    public void Internal_navigation_is_limited_to_the_host_page(string url, bool allowed) =>
        Assert.Equal(allowed, LinkPolicy.IsAllowedInternalNavigation(new Uri(url), Base));

    [Fact]
    public void Internal_navigation_is_refused_without_configuration() =>
        Assert.False(LinkPolicy.IsAllowedInternalNavigation(new Uri("https://os.exemple.fr/widget/host"), null));

    [Theory]
    [InlineData("https://os.exemple.fr/projets/abc", true)]
    [InlineData("https://OS.exemple.fr/taches", true)]
    [InlineData("https://os.exemple.fr/", true)]
    [InlineData("https://evil.example/projets/abc", false)]
    [InlineData("https://os.exemple.fr.evil.example/", false)]
    [InlineData("http://os.exemple.fr/", false)]
    [InlineData("mailto:a@b.fr", false)]
    [InlineData("file:///C:/x.exe", false)]
    public void External_links_open_only_the_configured_instance(string url, bool allowed) =>
        Assert.Equal(allowed, LinkPolicy.ExternalLinkTarget(new Uri(url), Base) is not null);

    [Theory]
    [InlineData("https://os.exemple.fr/widget/host?format=large", true)]
    [InlineData("https://os.exemple.fr/widget/host", true)]
    [InlineData("https://evil.example/widget/host", false)]
    [InlineData("https://os.exemple.fr/autre", false)]
    [InlineData("about:blank", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Messages_are_trusted_only_from_the_host_page(string? source, bool trusted) =>
        Assert.Equal(trusted, LinkPolicy.IsTrustedMessageSource(source, Base));
}
