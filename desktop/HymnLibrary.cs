using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ProyectorEscritorio;

internal sealed partial class HymnLibrary(string root, IReadOnlyDictionary<int, HymnLibrary.Hymn> hymns)
{
    internal string Root { get; } = root;
    internal IReadOnlyDictionary<int, Hymn> Hymns { get; } = hymns;

    private readonly Dictionary<int, int[]> timingCatalog = [];
    internal int TimedHymns => timingCatalog.Count;
    internal int HymnsWithAudio => Hymns.Values.Count(hymn => hymn.Slides.Length > 1 && (hymn.Instrumental is not null || hymn.Sung is not null));

    internal void RefreshTimingCatalog(string catalogFile)
    {
        timingCatalog.Clear();
        if (HymnsWithAudio == 0) return;
        foreach (string file in HymnTimingDiscovery.FindFiles(Root, catalogFile).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            foreach (var (number, cues) in HymnTimingDiscovery.ReadFile(file))
            {
                if (Hymns.TryGetValue(number, out var hymn) && hymn.Slides.Length == cues.Length && cues.Length > 1 &&
                    (hymn.Instrumental is not null || hymn.Sung is not null))
                    timingCatalog.TryAdd(number, cues);
            }
            if (TimedHymns == HymnsWithAudio) break;
        }
    }

    internal int[]? GetTimes(Hymn hymn, bool withAudio) => !withAudio ? null :
        hymn.Slides.Length == 1 ? [0] : timingCatalog.GetValueOrDefault(hymn.Number);

    internal static int ImportTimingCatalog(string source, string destination)
    {
        if (new FileInfo(source).Length > 1024 * 1024)
            throw new InvalidOperationException("El archivo de tiempos del Himnario es demasiado grande.");
        try
        {
            string json = File.ReadAllText(source);
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                throw new InvalidOperationException("Elige un archivo de tiempos válido del Himnario.");
            var numbers = new HashSet<int>();
            foreach (var hymn in document.RootElement.EnumerateObject())
            {
                if (!int.TryParse(hymn.Name, NumberStyles.None, CultureInfo.InvariantCulture, out int number) ||
                    number is < 1 or > 9999 || hymn.Name != number.ToString(CultureInfo.InvariantCulture) ||
                    !numbers.Add(number) || ReadCues(hymn.Value) is not { Length: > 1 })
                    throw new InvalidOperationException("El archivo contiene tiempos de himnos que no son válidos.");
            }
            if (numbers.Count == 0) throw new InvalidOperationException("El archivo de tiempos está vacío.");

            string temporary = destination + $".{Guid.NewGuid():N}.tmp";
            try
            {
                File.WriteAllText(temporary, json);
                File.Move(temporary, destination, overwrite: true);
            }
            finally { File.Delete(temporary); }
            return numbers.Count;
        }
        catch (JsonException error)
        {
            throw new InvalidOperationException("Elige un archivo de tiempos válido del Himnario.", error);
        }
    }

    internal static int[]? ReadCues(JsonElement times)
    {
        if (times.ValueKind != JsonValueKind.Array || times.GetArrayLength() > 255) return null;
        int[] cues = new int[times.GetArrayLength() + 1];
        int page = 1;
        foreach (var entry in times.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.Number || !entry.TryGetInt32(out int cue) ||
                cue <= cues[page - 1] || cue >= 86_400_000)
                return null;
            cues[page++] = cue;
        }
        return cues;
    }

    internal static HymnLibrary Load(string selected)
    {
        string root = Path.GetFullPath(selected);
        if (Path.GetFileName(Path.TrimEndingDirectorySeparator(root)).Equals("Letra", StringComparison.OrdinalIgnoreCase))
            root = Directory.GetParent(root)?.FullName ?? root;
        string lyrics = Path.Combine(root, "Letra");
        if (!Directory.Exists(lyrics))
            throw new InvalidOperationException("Elige la carpeta del Himnario que contiene Letra.");

        var music = Path.Combine(root, "Musica");
        var instrumentals = ReadTracks(Path.Combine(music, "Instrumental"));
        var sung = ReadTracks(Path.Combine(music, "Cantado"));
        var hymns = new SortedDictionary<int, Hymn>();
        foreach (string folder in Directory.EnumerateDirectories(lyrics).Order(StringComparer.OrdinalIgnoreCase))
        {
            var name = NumberedName().Match(Path.GetFileName(folder));
            if (!name.Success) continue;
            int number = int.Parse(name.Groups[1].Value, CultureInfo.InvariantCulture);
            string title = name.Groups[2].Value;
            var slides = Directory.EnumerateFiles(folder)
                .Where(file => Path.GetExtension(file).ToLowerInvariant() is ".jpg" or ".jpeg" or ".png")
                .OrderBy(file => int.TryParse(Path.GetFileNameWithoutExtension(file), out int page) ? page : int.MaxValue)
                .ThenBy(file => file, StringComparer.OrdinalIgnoreCase)
                .ToArray();
            if (slides.Length == 0) continue;
            hymns.TryAdd(number, new Hymn(number, title, slides, MatchTrack(instrumentals, number, title), MatchTrack(sung, number, title)));
        }
        if (hymns.Count == 0) throw new InvalidOperationException("No se encontraron láminas de himnos en la carpeta Letra.");
        return new HymnLibrary(root, hymns);
    }

    private static ILookup<int, string> ReadTracks(string folder)
    {
        var files = Directory.Exists(folder) ? Directory.EnumerateFiles(folder) : [];
        return files.Where(file => Path.GetExtension(file).Equals(".mp3", StringComparison.OrdinalIgnoreCase))
            .Select(file => (File: file, Name: NumberedName().Match(Path.GetFileNameWithoutExtension(file))))
            .Where(track => track.Name.Success)
            .ToLookup(track => int.Parse(track.Name.Groups[1].Value, CultureInfo.InvariantCulture), track => track.File);
    }

    private static string? MatchTrack(ILookup<int, string> tracks, int number, string title)
    {
        string normalizedTitle = Normalize(title);
        return tracks[number]
            .OrderByDescending(file => Normalize(NumberedName().Match(Path.GetFileNameWithoutExtension(file)).Groups[2].Value) == normalizedTitle)
            .ThenBy(file => file, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault();
    }

    private static string Normalize(string value) =>
        new(value.Normalize(NormalizationForm.FormD).Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant).ToArray());

    [GeneratedRegex(@"^([0-9]{1,4})\s*[-–.]\s*(\S.*)$")]
    private static partial Regex NumberedName();

    internal sealed record Hymn(int Number, string Title, string[] Slides, string? Instrumental, string? Sung);
}
