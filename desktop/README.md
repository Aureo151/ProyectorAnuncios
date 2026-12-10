# Proyector de Anuncios para Windows

El proyecto de escritorio está en esta carpeta. Requiere Windows, el SDK de .NET 10 y Microsoft Edge WebView2 Runtime.

Desde la raíz del repositorio, abre PowerShell y ejecuta:

    dotnet run --project desktop/ProyectorEscritorio.csproj

Para preparar una copia que incluya el entorno de ejecución de .NET:

    dotnet publish desktop/ProyectorEscritorio.csproj -c Release -r win-x64 --self-contained true -o desktop/publish

Distribuye la carpeta publicada completa. Inicia la app con ProyectorEscritorio.exe.

## Crear el instalador MSI

Instala WiX Toolset 5.0.2 y genera el MSI desde la raíz del repositorio.

    dotnet tool install --global wix --version 5.0.2
    .\desktop\installer\Build-Installer.ps1 -Version 1.0.2

El archivo queda en `desktop/installer/output`. Incluye la app y .NET, y crea accesos directos en el Escritorio y el menú Inicio. El instalador comprueba que Microsoft Edge WebView2 Runtime esté presente. Para reproducir YouTube también se necesita Brave.

Incrementa la versión para preparar una actualización. El instalador usa el mismo identificador de actualización entre versiones. Los datos se guardan en el perfil local de la app, fuera de la carpeta que administra el instalador.

Desde **Buscar actualizaciones**, la app consulta las publicaciones de GitHub con etiquetas `desktop-vX.Y.Z`. Cuando encuentra un MSI más reciente, pide confirmación, verifica el archivo descargado y abre Windows Installer. Cierra la proyección antes de instalar.

## Probar la proyección

1. Conecta el proyector y elige **Extender** con Win + P.
2. En la app selecciona **Pantalla 2** y proyecta un anuncio. La salida ocupa la segunda pantalla y el panel queda disponible en la primera.
3. En **Itinerario**, importa el Excel de ejemplo incluido en la salida.
4. En **Videos MP4**, elige un archivo local para proyectarlo, pausarlo o añadirlo al Programa del sábado durante esa sesión.

La app usa un perfil local independiente de Brave. Importa desde el panel el Excel y los datos bíblicos que quieras usar.

## Colaborar

Crea cada rama de trabajo a partir de desktop y abre tu pull request hacia desktop. El código de la ventana y la integración con WebView2 vive en esta carpeta. El proyecto copia hojas de estilo, fondos y componentes compartidos desde la raíz al compilar. Si cambias el HTML o los controladores de proyección, comprueba las dos versiones, porque cada una tiene sus propios archivos para esa parte.
