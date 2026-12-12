using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Automation;

namespace ProyectorEscritorio;

internal sealed class BraveProjection : IDisposable
{
    private readonly Process browser;
    private readonly FileStream profileLock;
    private readonly bool fullscreen;
    private readonly CancellationTokenSource cancellation = new();
    internal IntPtr Window { get; private set; }
    internal bool VideoFullscreen { get; private set; }
    internal bool HasExited => browser.HasExited;

    private BraveProjection(Process browser, FileStream profileLock, bool fullscreen)
    {
        this.browser = browser;
        this.profileLock = profileLock;
        this.fullscreen = fullscreen;
    }

    internal static Uri YouTubeUrl(string input)
    {
        if (!Uri.TryCreate(input.Trim(), UriKind.Absolute, out Uri? original) ||
            original.Scheme != Uri.UriSchemeHttps || !original.IsDefaultPort || original.UserInfo.Length > 0)
            throw new InvalidOperationException("Pega un enlace HTTPS de un video de YouTube.");

        string[] segments = original.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        string? id = null;
        if (original.Host == "youtu.be" && segments.Length == 1)
            id = segments[0];
        else if (original.Host is "youtube.com" or "www.youtube.com" or "m.youtube.com")
        {
            if (segments.Length == 1 && segments[0] == "watch")
                id = original.Query.TrimStart('?').Split('&').FirstOrDefault(item => item.StartsWith("v=", StringComparison.Ordinal))?[2..];
            else if (segments.Length == 2 && segments[0] is "shorts" or "live" or "embed")
                id = segments[1];
        }

        if (id is null || !Regex.IsMatch(id, @"\A[A-Za-z0-9_-]{11}\z"))
            throw new InvalidOperationException("Pega el enlace de un video de YouTube.");
        return new Uri("https://www.youtube.com/watch?v=" + id);
    }

    internal static BraveProjection Start(Uri video, string profile, Rectangle bounds, bool fullscreen = true, bool aggressiveBlocking = true)
    {
        var browserPath = new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
        }.Where(path => path.Length > 0)
            .Select(path => Path.Combine(path, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"))
            .FirstOrDefault(File.Exists)
            ?? throw new InvalidOperationException("Instala Brave en esta computadora para proyectar YouTube.");

        Directory.CreateDirectory(profile);
        FileStream profileLock;
        try { profileLock = new FileStream(Path.Combine(profile, "projection.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
        catch (IOException error) { throw new InvalidOperationException("Cierra la proyección de YouTube que está abierta e inténtalo de nuevo.", error); }

        try
        {
            BraveYouTubePreferences.SetAdBlocking(profile, aggressiveBlocking);
            var start = CreateStartInfo(browserPath, video, profile, bounds, fullscreen);
            var browser = Process.Start(start) ?? throw new InvalidOperationException("No se pudo abrir Brave.");
            return new BraveProjection(browser, profileLock, fullscreen);
        }
        catch
        {
            profileLock.Dispose();
            throw;
        }
    }

    internal static ProcessStartInfo CreateStartInfo(string browserPath, Uri video, string profile, Rectangle bounds, bool fullscreen)
    {
        var start = new ProcessStartInfo(browserPath);
        start.ArgumentList.Add("--user-data-dir=" + profile);
        start.ArgumentList.Add("--no-first-run");
        start.ArgumentList.Add("--no-default-browser-check");
        start.ArgumentList.Add("--disable-session-crashed-bubble");
        if (fullscreen)
        {
            start.ArgumentList.Add("--kiosk");
            start.ArgumentList.Add("--force-renderer-accessibility");
        }
        start.ArgumentList.Add("--autoplay-policy=no-user-gesture-required");
        start.ArgumentList.Add(FormattableString.Invariant($"--window-position={bounds.X},{bounds.Y}"));
        start.ArgumentList.Add(FormattableString.Invariant($"--window-size={bounds.Width},{bounds.Height}"));
        start.ArgumentList.Add("--app=" + video.AbsoluteUri);
        return start;
    }

    internal async Task<bool> PresentAsync(Rectangle bounds)
    {
        CancellationToken token = cancellation.Token;
        var deadline = DateTime.UtcNow.AddSeconds(12);
        while (DateTime.UtcNow < deadline)
        {
            token.ThrowIfCancellationRequested();
            browser.Refresh();
            if (browser.HasExited) throw new InvalidOperationException("Brave se cerró antes de mostrar el video.");
            Window = browser.MainWindowHandle;
            if (Window != IntPtr.Zero) break;
            await Task.Delay(125, token);
        }
        if (Window == IntPtr.Zero ||
            !SetWindowPos(Window, new IntPtr(-1), bounds.X, bounds.Y, bounds.Width, bounds.Height, 0x0010 | 0x0040))
            throw new InvalidOperationException("No se pudo colocar Brave en Pantalla 2.");

        if (!fullscreen) return true;
        IntPtr handle = Window;
        VideoFullscreen = await Task.Run(() => EnterVideoFullscreenAsync(handle, token), token);
        return VideoFullscreen;
    }

    private static async Task<bool> EnterVideoFullscreenAsync(IntPtr window, CancellationToken token)
    {
        await Task.Delay(500, token);
        // A fresh Brave profile can take longer to reach the YouTube player.
        var deadline = DateTime.UtcNow.AddSeconds(45);
        DateTime nextAction = DateTime.MinValue;
        var buttons = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
        while (DateTime.UtcNow < deadline)
        {
            token.ThrowIfCancellationRequested();
            try
            {
                var root = AutomationElement.FromHandle(window);
                AutomationElement? fullscreen = null;
                AutomationElement? play = null;
                AutomationElement? unmute = null;
                bool expanded = false;
                bool playing = false;
                foreach (AutomationElement button in root.FindAll(TreeScope.Descendants, buttons))
                {
                    string name = button.Current.Name.ToLower(CultureInfo.InvariantCulture);
                    if (name.StartsWith("exit full screen") || name.StartsWith("exit fullscreen") || name.StartsWith("salir de pantalla completa")) expanded = true;
                    if (name.StartsWith("pause") || name.StartsWith("pausar") || name.StartsWith("pausa ")) playing = true;
                    if (name.StartsWith("full screen") || name.StartsWith("fullscreen") || name.StartsWith("pantalla completa")) fullscreen = button;
                    if (name is "play" or "reproducir" or "play (k)" or "reproducir (k)" ||
                        name.StartsWith("play keyboard shortcut") || name.StartsWith("reproducir método abreviado")) play = button;
                    if (name.StartsWith("unmute") || name.StartsWith("activar sonido") || name.StartsWith("dejar de silenciar")) unmute = button;
                }
                if (expanded && playing && unmute is null) return true;
                if (DateTime.UtcNow >= nextAction && (expanded ? (playing ? unmute : play) : fullscreen ?? play) is { } control)
                {
                    token.ThrowIfCancellationRequested();
                    nextAction = DateTime.UtcNow.AddMilliseconds(1500);
                    if (GetForegroundWindow() != window) SetForegroundWindow(window);
                    control.SetFocus();
                    token.ThrowIfCancellationRequested();
                    bool enteringFullscreen = !expanded && control == fullscreen;
                    // YouTube's F shortcut supplies a real keyboard gesture to the player.
                    bool sent = GetForegroundWindow() == window && (enteringFullscreen
                        ? PressKey(0x46)
                        : control.Current.HasKeyboardFocus && PressKey(0x0D));
                    if (!sent && control.TryGetCurrentPattern(InvokePattern.Pattern, out object? pattern))
                        ((InvokePattern)pattern).Invoke();
                }
            }
            catch (ElementNotAvailableException) { }
            catch (InvalidOperationException) { }
            catch (COMException) { }
            await Task.Delay(350, token);
        }
        return false;
    }

    public void Dispose()
    {
        cancellation.Cancel();
        try
        {
            if (!browser.HasExited && (!browser.CloseMainWindow() || !browser.WaitForExit(700)))
            {
                browser.Kill(entireProcessTree: true);
                browser.WaitForExit(700);
            }
        }
        catch (InvalidOperationException) { }
        finally
        {
            browser.Dispose();
            profileLock.Dispose();
            cancellation.Dispose();
        }
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    private static bool PressKey(ushort key)
    {
        Input[] input =
        [
            new() { Type = 1, Data = new() { Key = new() { VirtualKey = key } } },
            new() { Type = 1, Data = new() { Key = new() { VirtualKey = key, Flags = 2 } } }
        ];
        return SendInput((uint)input.Length, input, Marshal.SizeOf<Input>()) == input.Length;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Input { public uint Type; public InputData Data; }
    [StructLayout(LayoutKind.Explicit)]
    private struct InputData
    {
        [FieldOffset(0)] public KeyInput Key;
        [FieldOffset(0)] public MouseInput Mouse;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct KeyInput { public ushort VirtualKey, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint count, Input[] input, int size);
}
