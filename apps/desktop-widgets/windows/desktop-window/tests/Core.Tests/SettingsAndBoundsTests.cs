using System.Text.Json;
using Xunit;

namespace VersatechOs.DesktopWidget.Core.Tests;

public class SettingsStoreTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "vtos-widget-tests-" + Guid.NewGuid().ToString("N"));

    private SettingsStore Store() => new(Path.Combine(_directory, "settings.json"));

    public void Dispose()
    {
        if (Directory.Exists(_directory)) Directory.Delete(_directory, recursive: true);
    }

    [Fact]
    public void Round_trips_non_secret_settings()
    {
        var expiry = DateTimeOffset.Parse("2027-01-31T00:00:00Z");
        Store().Save(new AppSettings
        {
            BaseUrl = "https://os.exemple.fr/",
            Format = "large",
            Backdrop = Backdrops.Mica,
            TokenExpiresAt = expiry,
            Left = 10, Top = 20, Width = 380, Height = 640,
        });

        var loaded = Store().Load();
        Assert.Equal("https://os.exemple.fr", loaded.BaseUrl);
        Assert.Equal("large", loaded.Format);
        Assert.Equal(Backdrops.Mica, loaded.Backdrop);
        Assert.Equal(expiry, loaded.TokenExpiresAt);
        Assert.Equal(380, loaded.Width);
        Assert.False(File.Exists(Path.Combine(_directory, "settings.json.tmp")));
    }

    [Fact]
    public void Missing_or_corrupt_file_gives_defaults()
    {
        Assert.Null(Store().Load().BaseUrl);
        Directory.CreateDirectory(_directory);
        File.WriteAllText(Path.Combine(_directory, "settings.json"), "{ not json");
        var loaded = Store().Load();
        Assert.Null(loaded.BaseUrl);
        Assert.Equal("medium", loaded.Format);
        Assert.Equal(Backdrops.Acrylic, loaded.Backdrop);
    }

    [Fact]
    public void Hostile_values_are_sanitized_on_load()
    {
        Directory.CreateDirectory(_directory);
        File.WriteAllText(
            Path.Combine(_directory, "settings.json"),
            """{"BaseUrl":"http://evil.example","Format":"enorme","Backdrop":"neon"}""");
        var loaded = Store().Load();
        Assert.Null(loaded.BaseUrl);
        Assert.Equal("medium", loaded.Format);
        Assert.Equal(Backdrops.Acrylic, loaded.Backdrop);
    }

    [Fact]
    public void The_settings_file_has_no_field_that_could_hold_the_token()
    {
        Store().Save(new AppSettings { BaseUrl = "https://os.exemple.fr" });
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(_directory, "settings.json")));
        foreach (var property in document.RootElement.EnumerateObject())
        {
            var name = property.Name.ToLowerInvariant();
            Assert.DoesNotContain("token", name.Replace("tokenexpiresat", ""));
            Assert.DoesNotContain("secret", name);
            Assert.DoesNotContain("password", name);
            Assert.DoesNotContain("authorization", name);
        }
        var typeProperties = typeof(AppSettings).GetProperties().Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(typeProperties, n => n.Contains("secret") || n.Contains("password") || n == "token" || n == "apitoken");
    }
}

public class WindowBoundsTests
{
    private static readonly Bounds Screen = new(0, 0, 1920, 1080);
    private static readonly Bounds Work = new(0, 0, 1920, 1040);

    [Fact]
    public void Default_is_top_right_of_the_work_area()
    {
        var bounds = WindowBounds.Default(Work);
        Assert.Equal(380, bounds.Width);
        Assert.Equal(640, bounds.Height);
        Assert.Equal(1920 - 380 - 24, bounds.Left);
        Assert.Equal(24, bounds.Top);
    }

    [Fact]
    public void Default_fits_small_screens()
    {
        var bounds = WindowBounds.Default(new Bounds(0, 0, 400, 300));
        Assert.True(bounds.Width >= WindowBounds.MinWidth && bounds.Height >= WindowBounds.MinHeight);
    }

    [Fact]
    public void Restores_a_visible_position()
    {
        var bounds = WindowBounds.Restore(100, 50, 400, 700, Screen, Work);
        Assert.Equal(new Bounds(100, 50, 400, 700), bounds);
    }

    [Fact]
    public void Falls_back_when_nothing_was_saved()
    {
        Assert.Equal(WindowBounds.Default(Work), WindowBounds.Restore(null, null, null, null, Screen, Work));
        Assert.Equal(WindowBounds.Default(Work), WindowBounds.Restore(10, 10, null, 600, Screen, Work));
    }

    [Theory]
    [InlineData(3000, 100)]   // ecran debranche a droite
    [InlineData(-2000, 100)]  // ecran debranche a gauche
    [InlineData(100, 5000)]
    [InlineData(1900, 100)]   // seulement 20 px visibles
    public void Falls_back_when_off_screen(double left, double top) =>
        Assert.Equal(WindowBounds.Default(Work), WindowBounds.Restore(left, top, 380, 640, Screen, Work));

    [Fact]
    public void Enforces_minimum_and_maximum_size()
    {
        var small = WindowBounds.Restore(100, 100, 10, 10, Screen, Work);
        Assert.Equal(WindowBounds.MinWidth, small.Width);
        Assert.Equal(WindowBounds.MinHeight, small.Height);
        var huge = WindowBounds.Restore(0, 0, 99999, 99999, Screen, Work);
        Assert.Equal(1920, huge.Width);
        Assert.Equal(1080, huge.Height);
    }

    [Fact]
    public void Multi_monitor_negative_origin_is_supported()
    {
        var virtualScreen = new Bounds(-1920, 0, 3840, 1080);
        var bounds = WindowBounds.Restore(-1500, 100, 380, 640, virtualScreen, Work);
        Assert.Equal(-1500, bounds.Left);
    }
}
