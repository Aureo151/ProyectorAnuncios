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

    internal WebView2 Panel => panel;
    internal Form? Output => projector;
    internal WebView2? OutputWebView => projection;
    internal BraveProjection? BraveOutput => brave;

    internal DesktopWindow(string? profile = null)
    {
        dataFolder = profile ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ProyectorAnuncios", "EdicionEscritorio");
        Text = "Proyector de Anuncios";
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
            if (brave?.HasExited == true) StopBrave();
        };
        FormClosing += (_, _) =>
        {
            updateLifetime.Cancel();
            StopBrave(restoreProjector: false);
            braveMonitor.Dispose();
            projector?.Close();
        };
        FormClosed += (_, _) => updateLifetime.Dispose();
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
                case "close":
                    projector?.Close();
                    break;
                case "video-error":
                    SendNotice("No se pudo reproducir el MP4. Comprueba que el archivo siga disponible y que use H.264.");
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
                    StopBrave();
                    await OpenProjectionAsync();
                }
                else SendProjectionUpdate();
                break;
            case "close":
                StopBrave(restoreProjector: false);
                projector?.Close();
                break;
            case "start-brave" when message.TryGetProperty("url", out var url) && url.ValueKind == JsonValueKind.String:
                await OpenBraveAsync(url.GetString() ?? "",
                    message.TryGetProperty("inProgram", out var inProgram) && inProgram.ValueKind == JsonValueKind.True);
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
                using (var dialog = new OpenFileDialog
                {
                    Title = "Elegir video MP4",
                    Filter = "Videos MP4 (*.mp4)|*.mp4",
                    CheckFileExists = true,
                    InitialDirectory = AppContext.BaseDirectory
                })
                {
                    if (dialog.ShowDialog(this) == DialogResult.OK) Send(panel, VideoSelection(dialog.FileName));
                }
                break;
            case "toggle-mp4":
                if (projectionReady) Send(projection, new { type = "DESKTOP_TOGGLE_MP4" });
                break;
            case "check-updates":
                await CheckForUpdateAsync();
                break;
        }
    }

    private bool ProjectionInUse => opening || projector is not null || brave is not null || savedPanelBounds is not null;

    private async Task CheckForUpdateAsync()
    {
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

    private async Task OpenBraveAsync(string input, bool inProgram)
    {
        var video = BraveProjection.YouTubeUrl(input);
        Screen target = Screen.AllScreens.FirstOrDefault(screen => !screen.Primary)
            ?? throw new InvalidOperationException("Windows no detecta Pantalla 2. Conéctala y usa el modo Extender.");
        StopBrave(restoreProjector: false);
        BraveProjection session;
        try
        {
            session = BraveProjection.Start(video, Path.Combine(dataFolder, "BraveYouTube"), target.Bounds);
        }
        catch
        {
            projector?.Show();
            throw;
        }
        brave = session;
        projector?.Hide();
        Send(panel, new { type = "DESKTOP_BRAVE", active = true, inProgram });
        braveMonitor.Start();
        try
        {
            if (!await session.PresentAsync(target.Bounds) && brave == session)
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

    private void StopBrave(bool restoreProjector = true)
    {
        if (brave is not { } session) return;
        brave = null;
        braveMonitor.Stop();
        session.Dispose();
        if (restoreProjector) projector?.Show();
        Send(panel, new { type = "DESKTOP_BRAVE", active = false });
    }

    internal static object VideoSelection(string path)
    {
        if (!File.Exists(path) || !Path.GetExtension(path).Equals(".mp4", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Elige un archivo MP4 disponible en esta computadora.");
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
            if (brave is not null && !window.IsDisposed) window.Hide();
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
