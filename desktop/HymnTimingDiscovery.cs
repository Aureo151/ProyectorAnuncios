using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace ProyectorEscritorio;

internal static partial class HymnTimingDiscovery
{
    internal static IEnumerable<string> FindFiles(string root, string importedCatalog)
    {
        foreach (string file in NearbyFiles(root)) yield return file;
        if (Directory.GetParent(root) is { } parent)
        {
            foreach (string file in NearbyFiles(parent.FullName)) yield return file;
        }
        yield return importedCatalog;
        foreach (string installed in InstalledFolders())
            foreach (string file in NearbyFiles(installed)) yield return file;
    }

    private static IEnumerable<string> NearbyFiles(string root)
    {
        string[] subfolders = ["", "Resources", "Data", "config", "www", "Resources/app", "Resources/www", "Resources/app.asar.unpacked"];
        foreach (string subfolder in subfolders)
        {
            string folder = Path.Combine(root, subfolder);
            yield return Path.Combine(folder, "Tiempos.json");
            yield return Path.Combine(folder, "HymnTimingCatalog.json");
            yield return Path.Combine(folder, "timings.json");
            yield return Path.Combine(folder, "index.html");
            foreach (string file in OtherCatalogs(folder)) yield return file;
        }
    }

    private static string[] OtherCatalogs(string folder)
    {
        try
        {
            if (Directory.Exists(folder))
                return Directory.GetFiles(folder, "*.json").Where(file =>
                    Path.GetFileName(file).Contains("tiempo", StringComparison.OrdinalIgnoreCase) ||
                    Path.GetFileName(file).Contains("timing", StringComparison.OrdinalIgnoreCase)).ToArray();
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return [];
    }

    private static bool IsHymnal(string? name) => name is not null &&
        (name.Contains("himnario", StringComparison.OrdinalIgnoreCase) || name.Contains("hymnal", StringComparison.OrdinalIgnoreCase));

    private static IEnumerable<string> InstalledFolders()
    {
        var folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        foreach (string root in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), local, Path.Combine(local, "Programs"),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData) })
        {
            try
            {
                if (Directory.Exists(root))
                    foreach (string folder in Directory.EnumerateDirectories(root).Where(path => IsHymnal(Path.GetFileName(path)))) folders.Add(folder);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        foreach (var (hive, view) in new[] { (RegistryHive.CurrentUser, RegistryView.Default), (RegistryHive.LocalMachine, RegistryView.Registry64), (RegistryHive.LocalMachine, RegistryView.Registry32) })
        {
            try
            {
                using var baseKey = RegistryKey.OpenBaseKey(hive, view);
                using var uninstall = baseKey.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall");
                if (uninstall is null) continue;
                foreach (string key in uninstall.GetSubKeyNames())
                {
                    using var app = uninstall.OpenSubKey(key);
                    if (!IsHymnal(app?.GetValue("DisplayName") as string)) continue;
                    if (app?.GetValue("InstallLocation") is string location && Directory.Exists(location)) folders.Add(location);
                    else if (app?.GetValue("DisplayIcon") is string icon)
                    {
                        string executable = icon.Split(',')[0].Trim().Trim('"');
                        if (File.Exists(executable) && Path.GetDirectoryName(executable) is { } directory) folders.Add(directory);
                    }
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (System.Security.SecurityException) { }
        }
        return folders;
    }

    internal static Dictionary<int, int[]> ReadFile(string file)
    {
        var catalog = new Dictionary<int, int[]>();
        try
        {
            if (!File.Exists(file) || new FileInfo(file).Length > 16 * 1024 * 1024) return catalog;
            string content = File.ReadAllText(file);
            if (Path.GetExtension(file).Equals(".json", StringComparison.OrdinalIgnoreCase))
            {
                using var document = JsonDocument.Parse(content);
                if (document.RootElement.ValueKind != JsonValueKind.Object) return catalog;
                foreach (var entry in document.RootElement.EnumerateObject())
                    if (int.TryParse(entry.Name, NumberStyles.None, CultureInfo.InvariantCulture, out int number) &&
                        HymnLibrary.ReadCues(entry.Value) is { Length: > 1 } cues) catalog.TryAdd(number, cues);
            }
            else
            {
                // The original hymnal stores timing marks in data-number and data-times attributes.
                foreach (Match span in TimingSpans().Matches(content))
                {
                    var attributes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    foreach (Match match in TimingAttributes().Matches(span.Value))
                        attributes.TryAdd(match.Groups[1].Value, WebUtility.HtmlDecode(match.Groups[2].Success ? match.Groups[2].Value : match.Groups[3].Value));
                    if (!attributes.TryGetValue("data-number", out string? rawNumber) ||
                        !int.TryParse(rawNumber, NumberStyles.None, CultureInfo.InvariantCulture, out int number) ||
                        !attributes.TryGetValue("data-times", out string? rawTimes)) continue;

                    string[] parts = rawTimes.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length is 0 or > 255) continue;
                    var cues = new int[parts.Length + 1];
                    bool valid = true;
                    for (int index = 0; index < parts.Length; index++)
                    {
                        if (!int.TryParse(parts[index], NumberStyles.None, CultureInfo.InvariantCulture, out int cue) || cue <= cues[index] || cue >= 86_400_000)
                        { valid = false; break; }
                        cues[index + 1] = cue;
                    }
                    if (valid) catalog.TryAdd(number, cues);
                }
            }
        }
        catch (JsonException) { }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return catalog;
    }

    [GeneratedRegex(@"<span\b[^>]*>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex TimingSpans();

    [GeneratedRegex("""\b(data-number|data-times)\s*=\s*(?:"([^"]*)"|'([^']*)')""", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex TimingAttributes();
}
