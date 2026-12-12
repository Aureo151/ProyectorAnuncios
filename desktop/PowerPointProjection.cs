using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace ProyectorEscritorio;

internal sealed class PowerPointProjection : IDisposable
{
    private dynamic? application;
    private dynamic? document;
    private dynamic? slideShow;
    private dynamic? view;
    private IntPtr window;

    internal bool HasEnded => !IsWindow(window) || !IsWindowVisible(window);

    internal static PowerPointProjection Start(string path, Rectangle bounds)
    {
        if (!File.Exists(path)) throw new InvalidOperationException("El archivo de PowerPoint ya no está disponible.");
        var type = Type.GetTypeFromProgID("PowerPoint.Application")
            ?? throw new InvalidOperationException("No se pudo iniciar PowerPoint en esta computadora.");
        var session = new PowerPointProjection();
        try
        {
            session.Open(type, path, bounds);
            return session;
        }
        catch
        {
            session.Dispose();
            throw;
        }
    }

    private void Open(Type type, string path, Rectangle bounds)
    {
        application = Activator.CreateInstance(type)!;
        dynamic? presentations = null;
        dynamic? settings = null;
        try
        {
            presentations = application.Presentations;
            int previousSecurity = (int)application.AutomationSecurity;
            try
            {
                application.AutomationSecurity = 3; // Force-disable macros.
                document = presentations.Open(path, -1, -1, 0); // Read-only copy, without an editor window.
            }
            finally { application.AutomationSecurity = previousSecurity; }

            settings = document!.SlideShowSettings;
            settings.ShowType = 1; // ppShowTypeSpeaker (full screen).
            settings.ShowPresenterView = 0;
            var existingWindows = SlideShowWindows();
            slideShow = settings.Run();
            view = slideShow!.View;
            view.AcceleratorsEnabled = -1; // msoTrue.
            window = SlideShowWindows().Except(existingWindows).SingleOrDefault();
            // PowerPoint chooses its own monitor. Place its slide-show window on the app's output.
            if (window == IntPtr.Zero || !SetWindowPos(window, new IntPtr(-1),
                bounds.X, bounds.Y, bounds.Width, bounds.Height, 0x0040))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "No se pudo colocar PowerPoint en la pantalla 2.");
        }
        finally
        {
            Release(settings);
            Release(presentations);
        }
    }

    internal void Move(int direction)
    {
        if (HasEnded || view is null) return;
        if (direction < 0) view.Previous();
        else view.Next();
    }

    internal void Focus()
    {
        if (!HasEnded) SetForegroundWindow(window);
    }

    public void Dispose()
    {
        try { if (window == IntPtr.Zero || !HasEnded) view?.Exit(); }
        catch (COMException) { }
        try
        {
            if (document is not null)
            {
                document.Saved = -1; // Discard changes to the temporary copy.
                document.Close();
            }
        }
        catch (COMException) { }
        finally
        {
            Release(view);
            Release(slideShow);
            Release(document);
            Release(application);
            view = slideShow = document = application = null;
            window = IntPtr.Zero;
        }
    }

    private static void Release(object? value)
    {
        if (value is not null) Marshal.ReleaseComObject(value);
    }

    private static HashSet<IntPtr> SlideShowWindows()
    {
        var processIds = new HashSet<uint>();
        foreach (var process in Process.GetProcessesByName("POWERPNT"))
        {
            using (process) processIds.Add((uint)process.Id);
        }

        var windows = new HashSet<IntPtr>();
        var className = new StringBuilder(256);
        EnumWindows((handle, _) =>
        {
            GetWindowThreadProcessId(handle, out uint processId);
            if (processIds.Contains(processId) && IsWindowVisible(handle) &&
                GetClassName(handle, className, className.Capacity) != 0 &&
                className.ToString().Equals("screenClass", StringComparison.OrdinalIgnoreCase))
                windows.Add(handle);
            return true;
        }, IntPtr.Zero);
        return windows;
    }

    private delegate bool EnumWindowCallback(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EnumWindows(EnumWindowCallback callback, IntPtr parameter);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder className, int maxCount);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr window);
}
