using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ProyectorEscritorio;

internal sealed class DesktopWindow : Form
{
    private readonly WebView2 panel = CreateWebView();
    private readonly string dataFolder;
    private readonly Uri entry = new(Path.Combine(AppContext.BaseDirectory, "web", "index.html"));
    private CoreWebView2Environment? environment;
    private Form? projector;
    private WebView2? projection;
    private bool projectionReady;
    private bool opening;
    private string? lastUpdate;
    private Rectangle? savedPanelBounds;
    private FormWindowState savedPanelState;
    private BraveProjection? brave;
    private readonly System.Windows.Forms.Timer braveMonitor = new() { Interval = 400 };
    private readonly CancellationTokenSource updateLifetime = new();
    private bool updating;
    private bool importingPresentation;
    private bool loadingHymns;
    private HymnLibrary? hymnLibrary;
    private readonly List<LocalPresentation> presentations = [];
    private readonly Dictionary<Guid, string> powerPointFiles = [];
    private PowerPointProjection? powerPoint;
    private readonly System.Windows.Forms.Timer powerPointMonitor = new() { Interval = 250 };
    private static readonly string[] VideoExtensions = [".mp4", ".m4v", ".webm", ".mov"];
    private static readonly string[] AudioExtensions = [".mp3", ".wav", ".m4a", ".ogg", ".opus", ".flac"];

    internal WebView2 Panel => panel;
    internal Form? Output => projector;
    internal WebView2? OutputWebView => projection;
    internal BraveProjection? BraveOutput => brave;

    internal DesktopWindow(string? profile = null)
    {
        dataFolder = profile ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ProyectorAnuncios", AppUpdates.IsPreview ? "EdicionEscritorio-Prueba" : "EdicionEscritorio");
        Text = AppUpdates.IsPreview ? "Proyector de Anuncios — Versión de prueba" : "Proyector de Anuncios";
        if (System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath) is { } appIcon) Icon = appIcon;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1190, 780);
        MinimumSize = new Size(760, 550);
        WindowState = FormWindowState.Maximized;
        BackColor = Color.FromArgb(15, 23, 42);
        Controls.Add(panel);
        Shown += async (_, _) =>
        {
            try
            {
                environment = await CoreWebView2Environment.CreateAsync(userDataFolder: dataFolder,
                    options: new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required"));
                if (IsDisposed) return;
                await ConfigureAsync(panel, entry);
                if (!IsDisposed) panel.CoreWebView2.ContainsFullScreenElementChanged += (_, _) => SyncPanelFullscreen();
            }
            catch (Exception error)
            {
                if (IsDisposed) return;
                MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        };
        braveMonitor.Tick += (_, _) =>
        {
            if (brave?.HasExited == true) StopBrave(endedNaturally: true);
        };
        powerPointMonitor.Tick += (_, _) =>
        {
            if (powerPoint is { } session && (session.HasEnded || Screen.AllScreens.All(screen => screen.Primary)))
                StopPowerPoint(returnToWelcome: true);
        };
        FormClosing += (_, _) =>
        {
            updateLifetime.Cancel();
            StopBrave(restoreProjector: false);
            braveMonitor.Dispose();
            StopPowerPoint();
            powerPointMonitor.Dispose();
            projector?.Close();
        };
        FormClosed += (_, _) =>
        {
            updateLifetime.Dispose();
            foreach (var presentation in presentations) presentation.Dispose();
        };
    }

    private static WebView2 CreateWebView() => new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };

    private async Task ConfigureAsync(WebView2 view, Uri expected)
    {
        await view.EnsureCoreWebView2Async(environment);
        if (view.IsDisposed) return;
        CoreWebView2 web = view.CoreWebView2;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.NavigationStarting += (_, e) => e.Cancel = !Matches(e.Uri, expected);
        web.NewWindowRequested += (_, e) => e.Handled = true;
        web.WebMessageReceived += async (_, e) =>
        {
            if (!Matches(e.Source, expected)) return;
            try { await HandleAsync(view, e.WebMessageAsJson); }
            catch (Exception error) { SendNotice(error.Message); }
        };
        web.Navigate(expected.AbsoluteUri);
    }

    private static bool Matches(string source, Uri expected) =>
        Uri.TryCreate(source, UriKind.Absolute, out Uri? uri)
        && uri.IsFile && string.Equals(uri.LocalPath, expected.LocalPath, StringComparison.OrdinalIgnoreCase)
        && uri.Query == expected.Query;

    private async Task HandleAsync(WebView2 sender, string json)
    {
        using var document = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 40 });
        JsonElement message = document.RootElement;
        if (message.ValueKind != JsonValueKind.Object || !message.TryGetProperty("action", out var action)
            || action.ValueKind != JsonValueKind.String) return;

        if (sender == projection)
        {
            switch (action.GetString())
            {
                case "ready":
                    projectionReady = true;
                    SendProjectionUpdate();
                    break;
                case "arrow" when message.TryGetProperty("direction", out var direction)
                                  && direction.TryGetInt32(out int step) && step is -1 or 1:
                    Send(panel, new { type = "DESKTOP_ARROW", direction = step });
                    break;
                case "hymn-cue" when message.TryGetProperty("slide", out var cue)
                                      && cue.ValueKind == JsonValueKind.Object:
                    Send(panel, new { type = "DESKTOP_HYMN_CUE", slide = cue });
                    break;
                case "close":
                    projector?.Close();
                    break;
                case "video-error":
                    SendVideoNotice();
                    break;
                case "hymn-error":
                    SendHymnNotice();
                    break;
            }
            return;
        }

        if (sender != panel) return;
        switch (action.GetString())
        {
            case "live":
            case "open":
                if (!message.TryGetProperty("payload", out var payload) || payload.ValueKind != JsonValueKind.Object) return;
                lastUpdate = payload.GetRawText();
                if (action.GetString() == "open")
                {
                    StopPowerPoint();
                    StopBrave();
                    await OpenProjectionAsync();
                }
                else SendProjectionUpdate();
                break;
            case "close":
                StopPowerPoint();
                StopBrave(restoreProjector: false);
                projector?.Close();
                break;
            case "start-brave" when message.TryGetProperty("url", out var url) && url.ValueKind == JsonValueKind.String:
                await OpenBraveAsync(url.GetString() ?? "",
                    message.TryGetProperty("inProgram", out var inProgram) && inProgram.ValueKind == JsonValueKind.True,
                    !message.TryGetProperty("fullscreen", out var fullscreen) || fullscreen.ValueKind != JsonValueKind.False,
                    !message.TryGetProperty("aggressiveBlocking", out var aggressive) || aggressive.ValueKind != JsonValueKind.False);
                break;
            case "queue-youtube" when message.TryGetProperty("url", out var queuedUrl) && queuedUrl.ValueKind == JsonValueKind.String:
                var video = BraveProjection.YouTubeUrl(queuedUrl.GetString() ?? "");
                Send(panel, new
                {
                    type = "DESKTOP_YOUTUBE_QUEUED",
                    slide = new { type = "youtube", title = "YouTube · " + video.Query[3..], url = video.AbsoluteUri }
                });
                break;
            case "stop-brave-and-project":
                if (message.TryGetProperty("payload", out var replacement) && replacement.ValueKind == JsonValueKind.Object)
                    lastUpdate = replacement.GetRawText();
                StopBrave();
                await OpenProjectionAsync();
                break;
            case "pick-mp4":
                if (ChooseFile("Elegir video", "Videos", VideoExtensions) is { } videoPath)
                    Send(panel, VideoSelection(videoPath));
                break;
            case "pick-audio":
                if (ChooseFile("Elegir música", "Archivos de audio", AudioExtensions) is { } audioPath)
                    Send(panel, new { type = "DESKTOP_AUDIO_SELECTED", title = Path.GetFileName(audioPath), url = new Uri(audioPath).AbsoluteUri });
                break;
            case "pick-presentation":
                await PickPresentationAsync();
                break;
            case "load-hymn-library":
                if (File.Exists(HymnFolderPreference)) await LoadHymnsAsync(File.ReadAllText(HymnFolderPreference));
                break;
            case "refresh-hymn-times":
                if (hymnLibrary is not null) await LoadHymnsAsync(hymnLibrary.Root);
                break;
            case "pick-hymn-times":
                if (ChooseFile("Importar tiempos del Himnario", "Catálogo de tiempos", [".json"]) is { } times)
                {
                    int count = HymnLibrary.ImportTimingCatalog(times, HymnTimingCatalogPath);
                    if (hymnLibrary is not null) await LoadHymnsAsync(hymnLibrary.Root);
                    SendNotice($"Tiempos importados para {count} himnos.");
                }
                break;
            case "pick-hymn-library":
                if (loadingHymns) break;
                using (var folder = new FolderBrowserDialog
                {
                    Description = "Elige la carpeta que contiene Letra y Musica",
                    UseDescriptionForTitle = true,
                    SelectedPath = hymnLibrary?.Root ?? "",
                    ShowNewFolderButton = false
                })
                {
                    if (folder.ShowDialog(this) == DialogResult.OK) await LoadHymnsAsync(folder.SelectedPath);
                }
                break;
            case "select-hymn" when message.TryGetProperty("number", out var hymnNumber)
                                     && hymnNumber.TryGetInt32(out int number)
                                     && message.TryGetProperty("mode", out var hymnMode)
                                     && hymnMode.ValueKind == JsonValueKind.String:
                SelectHymn(number, hymnMode.GetString(), message.TryGetProperty("queue", out var queue)
                    && queue.ValueKind == JsonValueKind.True);
                break;
            case "start-powerpoint" when message.TryGetProperty("id", out var presentationId)
                                      && presentationId.ValueKind == JsonValueKind.String && presentationId.TryGetGuid(out var id):
                OpenPowerPoint(id);
                break;
            case "stop-powerpoint":
                StopPowerPoint();
                break;
            case "powerpoint-step" when message.TryGetProperty("direction", out var powerPointStep)
                                     && powerPointStep.TryGetInt32(out int powerPointDirection) && powerPointDirection is -1 or 1:
                powerPoint?.Move(powerPointDirection);
                break;
            case "toggle-mp4":
                if (projectionReady) Send(projection, new { type = "DESKTOP_TOGGLE_MP4" });
                break;
            case "video-error":
                SendVideoNotice();
                break;
            case "hymn-error":
                SendHymnNotice();
                break;
            case "check-updates":
                await CheckForUpdateAsync();
                break;
        }
    }

    private void SendVideoNotice() =>
        SendNotice("No se pudo reproducir este video. Comprueba que el archivo siga disponible o prueba MP4 con H.264.");

    private void SendHymnNotice() =>
        SendNotice("No se pudo abrir un archivo del himno. Comprueba la carpeta vinculada.");

    private string HymnFolderPreference => Path.Combine(dataFolder, "HymnLibrary.txt");
    private string HymnTimingCatalogPath => Path.Combine(dataFolder, "HymnTimingCatalog.json");

    private async Task LoadHymnsAsync(string path)
    {
        if (loadingHymns) return;
        loadingHymns = true;
        Send(panel, new { type = "DESKTOP_HYMN_BUSY", busy = true });
        try
        {
            var library = await Task.Run(() =>
            {
                var loaded = HymnLibrary.Load(path);
                loaded.RefreshTimingCatalog(HymnTimingCatalogPath);
                return loaded;
            });
            if (IsDisposed) return;
            File.WriteAllText(HymnFolderPreference, library.Root);
            hymnLibrary = library;
            Send(panel, new
            {
                type = "DESKTOP_HYMN_LIBRARY",
                path = library.Root,
                timedHymns = library.TimedHymns,
                hymnsWithAudio = library.HymnsWithAudio,
                hymns = library.Hymns.Values.Select(hymn => new
                {
                    number = hymn.Number, title = hymn.Title,
                    instrumental = hymn.Instrumental is not null, sung = hymn.Sung is not null,
                    firstSlideUrl = new Uri(hymn.Slides[0]).AbsoluteUri,
                    cueTimes = library.GetTimes(hymn, true)
                })
            });
        }
        finally
        {
            loadingHymns = false;
            Send(panel, new { type = "DESKTOP_HYMN_BUSY", busy = false });
        }
    }

    private void SelectHymn(int number, string? mode, bool queue)
    {
        if (hymnLibrary is null || !hymnLibrary.Hymns.TryGetValue(number, out var hymn)) return;
        var (label, audio) = mode switch
        {
            "instrumental" => ("Instrumental", hymn.Instrumental),
            "sung" => ("Cantado", hymn.Sung),
            "lyrics" => ("Solo letra", null),
            _ => throw new InvalidOperationException("Elige un modo del Himnario.")
        };
        if (mode != "lyrics" && (audio is null || !File.Exists(audio)))
            throw new InvalidOperationException("La pista de ese modo no está disponible para este himno.");
        if (hymn.Slides.Any(file => !File.Exists(file)))
            throw new InvalidOperationException("Hay láminas que ya no están disponibles. Vuelve a vincular la carpeta del Himnario.");

        string title = $"{number:000} · {hymn.Title}";
        var id = Guid.NewGuid();
        string? audioUrl = audio is null ? null : new Uri(audio).AbsoluteUri;
        int[]? cues = hymnLibrary.GetTimes(hymn, audio is not null);
        Send(panel, new
        {
            type = "DESKTOP_HYMN_SELECTED",
            queue,
            item = new
            {
                label = title, sublabel = $"Himnario · {label}",
                slides = hymn.Slides.Select((file, page) => new
                {
                    type = "hymn", title, id, url = new Uri(file).AbsoluteUri, audioUrl, cueMs = cues?[page]
                })
            }
        });
    }

    private string? ChooseFile(string title, string label, string[] extensions)
    {
        string filter = string.Join(';', extensions.Select(extension => "*" + extension));
        using var dialog = new OpenFileDialog { Title = title, Filter = $"{label} ({filter})|{filter}", CheckFileExists = true };
        if (dialog.ShowDialog(this) != DialogResult.OK) return null;
        if (!extensions.Contains(Path.GetExtension(dialog.FileName), StringComparer.OrdinalIgnoreCase))
            throw new InvalidOperationException("Elige un archivo en uno de los formatos indicados.");
        return dialog.FileName;
    }

    private async Task PickPresentationAsync()
    {
        if (importingPresentation || ChooseFile("Elegir presentación", "Presentaciones", [".pdf", ".pptx"]) is not { } path)
            return;
        if (Path.GetExtension(path).Equals(".pptx", StringComparison.OrdinalIgnoreCase))
        {
            var id = Guid.NewGuid();
            var title = Path.GetFileNameWithoutExtension(path);
            powerPointFiles.Add(id, path);
            Send(panel, new
            {
                type = "DESKTOP_PRESENTATION_SELECTED", title, format = "pptx",
                slides = new[] { new { type = "powerpoint", title, id } }
            });
            return;
        }
        importingPresentation = true;
        Send(panel, new { type = "DESKTOP_PRESENTATION_BUSY", busy = true });
        try
        {
            var result = await LocalPresentation.LoadAsync(path);
            if (IsDisposed)
            {
                result.Dispose();
                return;
            }
            presentations.Add(result);
            Send(panel, new
            {
                type = "DESKTOP_PRESENTATION_SELECTED", title = result.Title, format = "pdf",
                slides = result.Slides.Select(slide => new { type = slide.Type, title = slide.Title, url = slide.Url })
            });
        }
        finally
        {
            importingPresentation = false;
            Send(panel, new { type = "DESKTOP_PRESENTATION_BUSY", busy = false });
        }
    }

    private void OpenPowerPoint(Guid id)
    {
        try
        {
            Screen target = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary)
                ?? throw new InvalidOperationException("Windows no detecta Pantalla 2. Conéctala y usa el modo Extender.");
            if (!powerPointFiles.TryGetValue(id, out string? path))
                throw new InvalidOperationException("Vuelve a elegir el archivo de PowerPoint.");

            StopPowerPoint();
            powerPoint = PowerPointProjection.Start(path, target.Bounds);
            StopBrave(restoreProjector: false);
            projector?.Hide();
            if (!Screen.FromControl(this).Primary && Screen.PrimaryScreen is { } primary)
            {
                FormWindowState state = WindowState;
                WindowState = FormWindowState.Normal;
                Location = primary.WorkingArea.Location;
                WindowState = state;
            }
            powerPoint.Focus();
            powerPointMonitor.Start();
            Send(panel, new { type = "DESKTOP_POWERPOINT", active = true });
        }
        catch (Exception error)
        {
            StopPowerPoint();
            if (brave is null) projector?.Show();
            Send(panel, new { type = "DESKTOP_POWERPOINT", active = false, failed = true });
            SendNotice(error is COMException ? "PowerPoint no pudo abrir la presentación." : error.Message);
        }
    }

    private void StopPowerPoint(bool returnToWelcome = false)
    {
        if (powerPoint is not { } session) return;
        powerPoint = null;
        powerPointMonitor.Stop();
        session.Dispose();
        Send(panel, new { type = "DESKTOP_POWERPOINT", active = false, returnToWelcome });
    }

    private bool ProjectionInUse => opening || projector is not null || brave is not null || powerPoint is not null || savedPanelBounds is not null;

    private async Task CheckForUpdateAsync()
    {
        if (AppUpdates.IsPreview)
        {
            SendNotice("Esta edición de prueba se distribuye por separado desde GitHub Releases.");
            return;
        }
        if (updating) return;
        updating = true;
        CancellationToken token = updateLifetime.Token;
        string? installer = null;
        bool installerStarted = false;
        try
        {
            Send(panel, new { type = "DESKTOP_UPDATE_STATUS", status = "Buscando…" });
            Version current = AppUpdates.CurrentVersion;
            var update = await AppUpdates.FindAsync(current, token);
            if (IsDisposed) return;
            if (update is null)
            {
                SendNotice($"La versión {current} está al día.");
                return;
            }
            if (ProjectionInUse)
            {
                SendNotice($"Está disponible la versión {update.Version}. Cierra la proyección antes de instalarla.");
                return;
            }

            var answer = MessageBox.Show(this,
                $"Versión actual {current}. Nueva versión {update.Version}.\n\n" +
                "¿Descargar y abrir el instalador? La app se cerrará al iniciar la instalación.",
                "Actualización del Proyector de Anuncios", MessageBoxButtons.YesNo,
                MessageBoxIcon.Information, MessageBoxDefaultButton.Button2);
            if (answer != DialogResult.Yes) return;

            Send(panel, new { type = "DESKTOP_UPDATE_STATUS", status = "Descargando…" });
            installer = await AppUpdates.DownloadAsync(update, token);
            if (IsDisposed) return;
            if (ProjectionInUse)
            {
                SendNotice("La proyección está abierta. Ciérrala y vuelve a buscar actualizaciones para instalar.");
                return;
            }
            AppUpdates.OpenInstaller(installer);
            installerStarted = true;
            Close();
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (OperationCanceledException)
        {
            SendNotice("La actualización tardó demasiado. Inténtalo otra vez cuando la conexión esté estable.");
        }
        catch (HttpRequestException)
        {
            SendNotice("No se pudo consultar o descargar la actualización. Comprueba la conexión e inténtalo de nuevo.");
        }
        finally
        {
            if (installer is not null && !installerStarted) AppUpdates.DeleteInstaller(installer);
            updating = false;
            Send(panel, new { type = "DESKTOP_UPDATE_STATUS", status = "" });
        }
    }

    private async Task OpenBraveAsync(string input, bool inProgram, bool fullscreen, bool aggressiveBlocking)
    {
        var video = BraveProjection.YouTubeUrl(input);
        Screen target = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary)
            ?? throw new InvalidOperationException("Windows no detecta Pantalla 2. Conéctala y usa el modo Extender.");
        StopPowerPoint();
        StopBrave(restoreProjector: false);
        projector?.Hide();
        Rectangle bounds = fullscreen ? target.Bounds : target.WorkingArea;
        BraveProjection session;
        try
        {
            session = BraveProjection.Start(video, Path.Combine(dataFolder, "BraveYouTube"), bounds, fullscreen, aggressiveBlocking);
        }
        catch
        {
            projector?.Show();
            throw;
        }
        brave = session;
        Send(panel, new { type = "DESKTOP_BRAVE", active = true, inProgram });
        braveMonitor.Start();
        try
        {
            if (!await session.PresentAsync(bounds) && brave == session)
                SendNotice("Brave está en Pantalla 2. Si YouTube muestra un aviso, ciérralo y usa el botón de pantalla completa del video.");
        }
        catch (OperationCanceledException) { }
        catch
        {
            if (brave != session) return;
            StopBrave();
            throw;
        }
    }

    private void StopBrave(bool restoreProjector = true, bool endedNaturally = false)
    {
        if (brave is not { } session) return;
        brave = null;
        braveMonitor.Stop();
        session.Dispose();
        if (restoreProjector) projector?.Show();
        Send(panel, new { type = "DESKTOP_BRAVE", active = false, endedNaturally });
    }

    internal static object VideoSelection(string path)
    {
        if (!File.Exists(path) || !VideoExtensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase))
            throw new InvalidOperationException("Elige un video compatible disponible en esta computadora.");
        return new
        {
            type = "DESKTOP_VIDEO_SELECTED",
            video = new { type = "video", id = Guid.NewGuid(), title = Path.GetFileNameWithoutExtension(path), url = new Uri(path).AbsoluteUri }
        };
    }

    private async Task OpenProjectionAsync()
    {
        if (projector is { IsDisposed: false } || opening)
        {
            if (brave is null && powerPoint is null) projector?.Show();
            if (projectionReady) Send(panel, new { type = "DESKTOP_PROJECTOR", connected = true });
            SendProjectionUpdate();
            return;
        }

        Screen? target = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary);
        if (target is null)
        {
            SendNotice("Windows no detecta Pantalla 2. Conéctala y usa el modo Extender.");
            Send(panel, new { type = "DESKTOP_PROJECTOR", connected = false });
            return;
        }

        opening = true;
        projectionReady = false;
        var window = new OutputWindow
        {
            Text = "Proyección en Pantalla 2", ShowInTaskbar = false, StartPosition = FormStartPosition.Manual,
            FormBorderStyle = FormBorderStyle.None, TopMost = true, BackColor = Color.Black, Bounds = target.Bounds
        };
        var view = CreateWebView();
        window.Controls.Add(view);
        projector = window;
        projection = view;
        window.FormClosed += (_, _) =>
        {
            if (projector != window) return;
            projector = null;
            projection = null;
            projectionReady = false;
            Send(panel, new { type = "DESKTOP_PROJECTOR", connected = false });
        };
        try
        {
            window.Show(this);
            await ConfigureAsync(view, new UriBuilder(entry) { Query = "projector=1" }.Uri);
            if ((brave is not null || powerPoint is not null) && !window.IsDisposed) window.Hide();
            if (!window.IsDisposed) Send(panel, new { type = "DESKTOP_PROJECTOR", connected = true });
        }
        catch
        {
            if (!window.IsDisposed) window.Close();
            throw;
        }
        finally { opening = false; }
    }

    private void SendProjectionUpdate()
    {
        if (projectionReady && lastUpdate is not null && projection is { IsDisposed: false })
            projection.CoreWebView2.PostWebMessageAsJson(lastUpdate);
    }

    private void SyncPanelFullscreen()
    {
        if (panel.CoreWebView2.ContainsFullScreenElement && savedPanelBounds is null)
        {
            Rectangle screen = Screen.FromControl(this).Bounds;
            savedPanelBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            savedPanelState = WindowState;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = screen;
        }
        else if (!panel.CoreWebView2.ContainsFullScreenElement && savedPanelBounds is { } previous)
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = previous;
            WindowState = savedPanelState;
            savedPanelBounds = null;
        }
    }

    private static void Send(WebView2? view, object message)
    {
        if (view is { IsDisposed: false, CoreWebView2: { } web })
            web.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    private void SendNotice(string text) => Send(panel, new { type = "DESKTOP_NOTICE", text });

    private sealed class OutputWindow : Form
    {
        protected override bool ShowWithoutActivation => true;
    }
}
