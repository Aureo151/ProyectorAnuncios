using System.Globalization;
using System.Text.Json.Nodes;

namespace ProyectorEscritorio;

internal static class BraveYouTubePreferences
{
    // YouTubeUrl sends all supported links to this host.
    private const string YouTubePattern = "www.youtube.com,*";
    private const string CosmeticFiltering = "cosmeticFilteringV2";

    internal static void SetAdBlocking(string profile, bool aggressive)
    {
        string folder = Path.Combine(profile, "Default");
        Directory.CreateDirectory(folder);
        string file = Path.Combine(folder, "Preferences");
        JsonObject preferences = File.Exists(file)
            ? JsonNode.Parse(File.ReadAllText(file))!.AsObject()
            : new JsonObject();
        var exceptions = GetObject(GetObject(GetObject(preferences, "profile"), "content_settings"), "exceptions");
        string modified = (DateTime.UtcNow.ToFileTimeUtc() / 10).ToString(CultureInfo.InvariantCulture);

        // Brave uses 2 for blocked ads/trackers, and cosmetic filtering 1 for aggressive or 2 for standard.
        bool changed = SetSiteRule(exceptions, "braveShields", JsonValue.Create(1)!, modified);
        changed |= SetSiteRule(exceptions, "shieldsAds", JsonValue.Create(2)!, modified);
        changed |= SetSiteRule(exceptions, "trackers", JsonValue.Create(2)!, modified);
        changed |= SetSiteRule(exceptions, CosmeticFiltering, new JsonObject { [CosmeticFiltering] = aggressive ? 1 : 2 }, modified);
        if (!changed) return;

        string temporary = Path.Combine(folder, $"Preferences.{Guid.NewGuid():N}.tmp");
        try
        {
            File.WriteAllText(temporary, preferences.ToJsonString());
            File.Move(temporary, file, overwrite: true);
        }
        finally { File.Delete(temporary); }
    }

    private static bool SetSiteRule(JsonObject exceptions, string category, JsonNode value, string modified)
    {
        var rule = GetObject(GetObject(exceptions, category), YouTubePattern);
        if (JsonNode.DeepEquals(rule["setting"], value)) return false;
        rule["setting"] = value;
        rule["last_modified"] = modified;
        return true;
    }

    private static JsonObject GetObject(JsonObject parent, string name)
    {
        if (parent[name] is { } existing) return existing.AsObject();
        var value = new JsonObject();
        parent[name] = value;
        return value;
    }
}
