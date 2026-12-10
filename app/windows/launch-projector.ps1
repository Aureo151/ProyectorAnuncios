[CmdletBinding()]
param(
    [string]$BrowserPath = '',
    [string]$BrowserProfile = ''
)

$ErrorActionPreference = 'Stop'
if (-not $BrowserPath) {
    $BrowserPath = @(
        "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe"
        "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe"
        "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $BrowserPath) { throw 'No se encontro Brave ni Google Chrome.' }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class ChromiumProjectionWindow
{
    private delegate bool EnumWindow(IntPtr window, IntPtr data);
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] private struct Input { public uint Type; public InputData Data; }
    [StructLayout(LayoutKind.Explicit)] private struct InputData
    {
        [FieldOffset(0)] public KeyInput Key;
        [FieldOffset(0)] public MouseInput Mouse;
    }
    [StructLayout(LayoutKind.Sequential)] private struct KeyInput
    { public ushort VirtualKey, Scan; public uint Flags, Time; public UIntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] private struct MouseInput
    { public int X, Y; public uint Data, Flags, Time; public UIntPtr Extra; }

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindow callback, IntPtr data);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] private static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int mode);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint source, uint target, bool attach);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr processId);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern uint SendInput(uint count, Input[] input, int size);

    public static Dictionary<IntPtr, string> Find(string marker)
    {
        var matches = new Dictionary<IntPtr, string>();
        EnumWindows(delegate(IntPtr window, IntPtr unused) {
            if (!IsWindowVisible(window)) return true;
            var className = new StringBuilder(64);
            GetClassName(window, className, className.Capacity);
            if (className.ToString() != "Chrome_WidgetWin_1") return true;
            var title = new StringBuilder(512);
            GetWindowText(window, title, title.Capacity);
            if (title.ToString().Contains(marker)) matches.Add(window, title.ToString());
            return true;
        }, IntPtr.Zero);
        return matches;
    }

    private static bool CoversDisplay(IntPtr window, int x, int y, int width, int height)
    {
        Rect rect;
        return GetWindowRect(window, out rect) && Math.Abs(rect.Left - x) <= 3 && Math.Abs(rect.Top - y) <= 3
            && Math.Abs(rect.Right - x - width) <= 3 && Math.Abs(rect.Bottom - y - height) <= 3;
    }

    public static string Bounds(IntPtr window)
    {
        Rect rect;
        return GetWindowRect(window, out rect) ? String.Format("{0},{1} {2}x{3}", rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top) : "";
    }

    public static bool Present(IntPtr window, int x, int y, int width, int height)
    {
        if (CoversDisplay(window, x, y, width, height)) return true;
        IntPtr previous = GetForegroundWindow();
        if (IsZoomed(window) || IsIconic(window)) ShowWindow(window, 9);
        // Leave an inset until the browser enters F11 fullscreen.
        SetWindowPos(window, IntPtr.Zero, x + 16, y + 16, width - 32, height - 64, 0x0014);
        for (int attempt = 0; attempt < 8 && !Activate(window); attempt++) Thread.Sleep(60);
        if (GetForegroundWindow() != window) return false;
        Input[] key = {
            new Input { Type = 1, Data = new InputData { Key = new KeyInput { VirtualKey = 0x7A } } },
            new Input { Type = 1, Data = new InputData { Key = new KeyInput { VirtualKey = 0x7A, Flags = 2 } } }
        };
        if (GetForegroundWindow() != window) return false;
        if (SendInput((uint)key.Length, key, Marshal.SizeOf(typeof(Input))) != key.Length) return false;
        for (int attempt = 0; attempt < 20; attempt++)
        {
            Thread.Sleep(35);
            if (CoversDisplay(window, x, y, width, height)) {
                if (previous != IntPtr.Zero && previous != window && GetForegroundWindow() == window) Activate(previous);
                return true;
            }
        }
        return false;
    }

    private static bool Activate(IntPtr window)
    {
        if (GetForegroundWindow() == window || (SetForegroundWindow(window) && GetForegroundWindow() == window)) return true;
        uint foreground = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
        uint current = GetCurrentThreadId();
        uint target = GetWindowThreadProcessId(window, IntPtr.Zero);
        bool attachedForeground = foreground != 0 && current != foreground && AttachThreadInput(current, foreground, true);
        bool attachedTarget = target != 0 && target != foreground && current != target && AttachThreadInput(current, target, true);
        try {
            BringWindowToTop(window);
            SetForegroundWindow(window);
        } finally {
            if (attachedTarget) AttachThreadInput(current, target, false);
            if (attachedForeground) AttachThreadInput(current, foreground, false);
        }
        return GetForegroundWindow() == window;
    }
}
'@

[ChromiumProjectionWindow]::SetThreadDpiAwarenessContext([IntPtr](-4)) | Out-Null
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$token = [Guid]::NewGuid().ToString('N')
$uri = [Uri]::new((Join-Path $root 'index.html')).AbsoluteUri + '?windowsProjection=' + $token
$marker = 'IASD-' + $token
$browserArgs = @($uri)
if ($BrowserProfile) {
    $browserArgs = @("--user-data-dir=`"$BrowserProfile`"", $uri)
}
Start-Process -FilePath $BrowserPath -ArgumentList $browserArgs

$handled = @{}
$lastSeen = [DateTime]::UtcNow
$started = $false
do {
    $windows = [ChromiumProjectionWindow]::Find($marker)
    if ($windows.Count) {
        $started = $true
        $lastSeen = [DateTime]::UtcNow
    }
    $target = [System.Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1
    if ($target) {
        $bounds = $target.Bounds
        foreach ($window in $windows.GetEnumerator()) {
            if ($window.Value -notmatch ('\[' + $marker + '-P-(\d+)\]')) { continue }
            $request = $Matches[1]
            if ($handled[$window.Key] -eq $request) { continue }
            # A new request is tried once, so pressing Escape keeps manual control.
            $handled[$window.Key] = $request
            Write-Verbose "Request $request. Screen $bounds. Before $([ChromiumProjectionWindow]::Bounds($window.Key))."
            $fullscreen = [ChromiumProjectionWindow]::Present($window.Key, $bounds.X, $bounds.Y, $bounds.Width, $bounds.Height)
            Write-Verbose "Fullscreen $fullscreen. After $([ChromiumProjectionWindow]::Bounds($window.Key))."
        }
    }
    foreach ($handle in @($handled.Keys)) {
        if (-not $windows.ContainsKey($handle)) { $handled.Remove($handle) }
    }
    Start-Sleep -Milliseconds 200
    $idleSeconds = if ($started) { 120 } else { 30 }
} while (([DateTime]::UtcNow - $lastSeen).TotalSeconds -lt $idleSeconds)
