using Windows.Data.Pdf;
using Windows.Storage;
using Windows.Storage.Streams;

namespace ProyectorEscritorio;

internal sealed class LocalPresentation : IDisposable
{
    private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory("ProyectorDiapositivas-");
    internal string Title { get; }
    internal List<Slide> Slides { get; } = [];

    private LocalPresentation(string path) => Title = Path.GetFileNameWithoutExtension(path);

    internal static async Task<LocalPresentation> LoadAsync(string path)
    {
        var presentation = new LocalPresentation(path);
        try
        {
            var document = await PdfDocument.LoadFromFileAsync(await StorageFile.GetFileFromPathAsync(path));
            var temporaryFolder = await StorageFolder.GetFolderFromPathAsync(presentation.folder.FullName);
            for (uint index = 0; index < document.PageCount; index++)
            {
                using var page = document.GetPage(index);
                var name = $"pagina-{index + 1}.png";
                var file = await temporaryFolder.CreateFileAsync(name, CreationCollisionOption.FailIfExists);
                using IRandomAccessStream stream = await file.OpenAsync(FileAccessMode.ReadWrite);
                double scale = Math.Min(1920 / page.Size.Width, 1440 / page.Size.Height);
                await page.RenderToStreamAsync(stream, new PdfPageRenderOptions
                {
                    DestinationWidth = Math.Max(1u, (uint)(page.Size.Width * scale)),
                    DestinationHeight = Math.Max(1u, (uint)(page.Size.Height * scale))
                });
                presentation.Slides.Add(new("presentation", $"{presentation.Title} · {index + 1}", new Uri(file.Path).AbsoluteUri));
            }
            if (presentation.Slides.Count == 0) throw new InvalidOperationException("La presentación está vacía.");
            return presentation;
        }
        catch
        {
            presentation.Dispose();
            throw;
        }
    }

    public void Dispose()
    {
        try
        {
            foreach (var file in folder.EnumerateFiles()) file.Delete();
            folder.Delete();
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    internal sealed record Slide(string Type, string Title, string Url);
}
