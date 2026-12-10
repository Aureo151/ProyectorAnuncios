using Microsoft.Web.WebView2.Core;

namespace ProyectorEscritorio;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        try
        {
            CoreWebView2Environment.GetAvailableBrowserVersionString();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show("Instala Microsoft Edge WebView2 Runtime para abrir el proyector.",
                "Proyector de Anuncios", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        Application.Run(new DesktopWindow());
    }
}
