using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;

namespace ProyectorEscritorio;

internal static class AppUpdates
{
    private const string Repository = "Aureo151/ProyectorAnuncios";
    private const string TagPrefix = "desktop-v";
    private const long MaximumInstallerSize = 512L * 1024 * 1024;
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };
    private static readonly HttpClient Client = CreateClient();
    internal static bool IsPreview => typeof(AppUpdates).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
        .InformationalVersion.Split('+')[0].Contains('-') == true;

    internal static Version CurrentVersion
    {
        get
        {
            Version version = typeof(AppUpdates).Assembly.GetName().Version!;
            return new Version(version.Major, version.Minor, version.Build);
        }
    }

    private static HttpClient CreateClient()
    {
        var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.UserAgent.ParseAdd("ProyectorAnuncios-Desktop/" + CurrentVersion);
        return client;
    }

    internal static async Task<Update?> FindAsync(Version current, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get,
            $"https://api.github.com/repos/{Repository}/releases?per_page=30");
        request.Headers.Accept.ParseAdd("application/vnd.github+json");
        request.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
        using var response = await Client.SendAsync(request, token);
        response.EnsureSuccessStatusCode();
        var releases = await response.Content.ReadFromJsonAsync<Release[]>(JsonOptions, token)
            ?? throw new InvalidDataException("GitHub no devolvió la lista de versiones.");
        Update? newest = null;
        foreach (var release in releases)
        {
            if (release.Draft || release.Prerelease || !release.TagName.StartsWith(TagPrefix, StringComparison.Ordinal) ||
                !Version.TryParse(release.TagName[TagPrefix.Length..], out Version? version) ||
                version.Build < 0 || release.TagName != TagPrefix + version.ToString(3) ||
                version <= current || (newest is not null && version <= newest.Version))
                continue;

            string name = $"Proyector-Anuncios-Windows-x64-{version}.msi";
            string address = $"https://github.com/{Repository}/releases/download/{release.TagName}/{name}";
            var asset = release.Assets.FirstOrDefault(file => file.Name == name && file.State == "uploaded" &&
                file.BrowserDownloadUrl == address && file.Size > 0 && file.Size <= MaximumInstallerSize);
            if (asset?.Digest is not { Length: 71 } digest || !digest.StartsWith("sha256:", StringComparison.Ordinal))
                continue;
            byte[] hash;
            try { hash = Convert.FromHexString(digest[7..]); }
            catch (FormatException) { continue; }
            newest = new Update(version, name, new Uri(address), asset.Size, hash);
        }
        return newest;
    }

    internal static async Task<string> DownloadAsync(Update update, CancellationToken token)
    {
        using var timeLimit = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeLimit.CancelAfter(TimeSpan.FromMinutes(5));
        token = timeLimit.Token;
        var directory = Directory.CreateTempSubdirectory("ProyectorActualizacion-");
        string path = Path.Combine(directory.FullName, update.Name);
        try
        {
            using var initial = await Client.GetAsync(update.Address, HttpCompletionOption.ResponseHeadersRead, token);
            using HttpResponseMessage? redirected = initial.StatusCode is HttpStatusCode.Found or HttpStatusCode.TemporaryRedirect
                ? await Client.GetAsync(AssetRedirect(initial.Headers.Location), HttpCompletionOption.ResponseHeadersRead, token)
                : null;
            var response = redirected ?? initial;
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength is long length && length != update.Size)
                throw new InvalidDataException("El tamaño del instalador no coincide.");

            await using var source = await response.Content.ReadAsStreamAsync(token);
            await using var destination = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                bufferSize: 65536, useAsync: true);
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            byte[] buffer = new byte[65536];
            long total = 0;
            int lengthRead;
            while ((lengthRead = await source.ReadAsync(buffer, token)) != 0)
            {
                total += lengthRead;
                if (total > update.Size) throw new InvalidDataException("El tamaño del instalador no coincide.");
                hash.AppendData(buffer, 0, lengthRead);
                await destination.WriteAsync(buffer.AsMemory(0, lengthRead), token);
            }
            if (total != update.Size || !CryptographicOperations.FixedTimeEquals(hash.GetHashAndReset(), update.Hash))
                throw new InvalidDataException("La descarga no pasó la verificación del instalador.");
            return path;
        }
        catch
        {
            DeleteInstaller(path);
            throw;
        }
    }

    private static Uri AssetRedirect(Uri? uri)
    {
        if (uri is not { IsAbsoluteUri: true, Scheme: "https", IsDefaultPort: true, UserInfo: "" } ||
            uri.Host is not ("release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
            throw new InvalidDataException("GitHub devolvió una dirección de descarga inesperada.");
        return uri;
    }

    internal static void OpenInstaller(string path)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "msiexec.exe"));
        start.ArgumentList.Add("/i");
        start.ArgumentList.Add(path);
        start.ArgumentList.Add("/norestart");
        using Process installer = Process.Start(start) ?? throw new InvalidOperationException("No se pudo abrir el instalador.");
    }

    internal static void DeleteInstaller(string path)
    {
        try
        {
            File.Delete(path);
            Directory.Delete(Path.GetDirectoryName(path)!);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    internal sealed record Update(Version Version, string Name, Uri Address, long Size, byte[] Hash);
    private sealed record Release(string TagName, bool Draft, bool Prerelease, ReleaseAsset[] Assets);
    private sealed record ReleaseAsset(string Name, string State, string BrowserDownloadUrl, long Size, string? Digest);
}
