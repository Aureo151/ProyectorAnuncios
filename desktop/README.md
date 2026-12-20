# Proyector de Anuncios para Windows

El proyecto de escritorio está en esta carpeta. Requiere Windows, el SDK de .NET 10 y Microsoft Edge WebView2 Runtime.

[Descargar el instalador 1.2.2 para Windows de 64 bits](https://github.com/Aureo151/ProyectorAnuncios/releases/download/desktop-v1.2.2/Proyector-Anuncios-Windows-x64-1.2.2.msi)

## Edición de prueba 1.2.3 beta 1

[Descargar la edición de prueba (.zip)](https://github.com/Aureo151/ProyectorAnuncios/releases/download/desktop-v1.2.3-beta.1/Proyector-Anuncios-Windows-x64-1.2.3-beta.1.zip). Extrae todos los archivos en una carpeta y abre `ProyectorEscritorio.exe`. Usa un perfil de datos independiente de la edición estable. En la prueba puedes preparar un programa, revisar el nuevo panel y vincular tu biblioteca del Himnario.

Los ajustes de proyección se organizan en Apariencia, Cintilla y Controles. Los programas guardados y la edición de orden se abren desde la pestaña Programa. Los videos externos continúan con el siguiente elemento del programa al cerrarlos, y las letras de los himnos se precargan para evitar parpadeos entre láminas.

La rama de pruebas es `desktop-preview`. La publicación estable y sus actualizaciones se mantienen en `desktop`. Para generar la copia portable de prueba usa el comando `dotnet publish` de abajo y comprime la carpeta de salida completa.

Desde la raíz del repositorio, abre PowerShell y ejecuta:

    dotnet run --project desktop/ProyectorEscritorio.csproj

Para preparar una copia que incluya el entorno de ejecución de .NET:

    dotnet publish desktop/ProyectorEscritorio.csproj -c Release -r win-x64 --self-contained true -o desktop/publish

Distribuye la carpeta publicada completa. Inicia la app con ProyectorEscritorio.exe.

## Crear el instalador MSI

En la rama estable `desktop`, instala WiX Toolset 5.0.2 y genera el MSI desde la raíz del repositorio.

    dotnet tool install --global wix --version 5.0.2
    .\desktop\installer\Build-Installer.ps1 -Version 1.2.2

El archivo queda en `desktop/installer/output`. Incluye la app y .NET, y crea accesos directos en el Escritorio y el menú Inicio. El instalador comprueba que Microsoft Edge WebView2 Runtime esté presente. Para reproducir YouTube también se necesita Brave.

Incrementa la versión para preparar una actualización. El instalador usa el mismo identificador de actualización entre versiones. Los datos se guardan en el perfil local de la app, fuera de la carpeta que administra el instalador.

Desde **Buscar actualizaciones**, la app consulta las publicaciones de GitHub con etiquetas `desktop-vX.Y.Z`. Cuando encuentra un MSI más reciente, pide confirmación, verifica el archivo descargado y abre Windows Installer. Cierra la proyección antes de instalar.

## Probar la proyección

1. Conecta el proyector y elige **Extender** con Win + P.
2. En la app selecciona **Pantalla 2** y proyecta un anuncio. La salida ocupa la segunda pantalla y el panel queda disponible en la primera.
3. En **Itinerario**, importa el Excel de ejemplo incluido en la salida.
4. En **Presentaciones**, elige un PDF o PPTX y pulsa **Proyectar** o **Añadir al programa**. Los PDF se proyectan como páginas. Los PPTX se abren con PowerPoint en pantalla 2 con sus animaciones, transiciones y videos, mientras el panel queda en pantalla 1. Usa **Volver a Bienvenidos** o Esc para terminar. Los archivos cargados y sus entradas en el programa duran solo la sesión.
5. En **Música**, usa **Pistas** para cargar y reproducir audios individuales. En **Listas de reproducción**, crea listas, añade pistas y ordénalas para que suenen seguidas. Las pistas y las listas nuevas duran solo la sesión. **Conservar** las guarda en el perfil local junto con los audios necesarios para reproducirlas al volver a abrir la app.
6. En **Videos**, elige un MP4, M4V, MOV o WebM. La reproducción depende de los códecs del archivo. Puedes proyectarlo, pausarlo o añadirlo al programa de esa sesión.
7. En **Biblia**, marca los versículos que quieres leer y pulsa **Añadir selección al programa**. El fondo de Biblia se aplica al mostrar versículos. Para otras diapositivas, los fondos de culto y los paisajes están en **Fondo de proyección**.

En **Vista previa** puedes revisar contenido en grande en pantalla 1. Usa las flechas para recorrerlo y Esc para volver al panel. Las fotos horizontales aprovechan el espacio disponible sobre la cintilla sin recortes.

En **Programa del sábado**, arrastra el icono de cada elemento para cambiar su posición. Puedes marcar la bienvenida al inicio y la despedida al final. Al proyectar un itinerario, aparece primero la portada **Anuncios Iglesia Zona 6**. En **Ajustes de proyección**, elige los mensajes, los colores o los fondos y usa **Fin del programa** para mostrar una despedida en cualquier momento.

Escribe un nombre y pulsa **Guardar programa** para conservar el orden, las fotos y el contenido compatible. Desde **Programas guardados**, selecciona un programa y pulsa **Cargar** o **Borrar**. Los videos locales y las presentaciones duran solo la sesión. Al pulsar un elemento del programa, su vista previa aparece en el monitor secundario del panel. Usa **Ver siguiente** para volver al monitor de la próxima diapositiva.

En **Nuevo Anuncio Texto**, ajusta independientemente el tamaño del título y del mensaje. La vista previa utiliza el mismo diseño, fondo y cintilla de la proyección. Si el texto supera el espacio de la diapositiva, el formulario muestra un aviso para que puedas ajustar el tamaño.

El panel muestra la siguiente diapositiva del contenido en curso. Para presentaciones abiertas en PowerPoint, indica el contenido que seguirá en el programa. Las teclas izquierda y derecha y Re Pág y Av Pág cambian de diapositiva; Espacio permite avanzar cuando no estás editando o usando otro control. PowerPoint recibe las teclas al comenzar la presentación en pantalla 2.

| Atajo | Acción |
| --- | --- |
| F5 | Proyectar en pantalla completa local |
| F6 | Abrir vista previa |
| F7 | Mostrar despedida |
| F8 | Abrir proyector |
| F9 | Pantalla negra |
| F10 | Bienvenida |
| F11 | Limpiar texto |
| Esc | Salir de pantalla completa o de vista previa |

En **Ajustes de proyección → Añadir fondos**, selecciona imágenes JPG, PNG o WebP. Se guardan en el perfil de la app y aparecen en **Mis fondos**. Selecciona un fondo personalizado y pulsa **Quitar fondo** para eliminarlo. También puedes utilizar un fondo propio al proyectar versículos.

En **Videos → YouTube**, la pantalla completa automática en pantalla 2 y el bloqueo agresivo de anuncios solo para YouTube vienen activados. La app guarda estas opciones en la computadora y usa un perfil independiente de Brave. Importa desde el panel el Excel y los datos bíblicos que quieras usar.

Usa **Cerrar video** para volver a **Bienvenidos**. Si estabas proyectando desde el **Programa del sábado**, pulsa **Siguiente** para continuar.

## Himnario

1. En **Himnario → Vincular carpeta del Himnario**, elige la carpeta local que contiene `Letra` y `Musica`. Los archivos se leen desde esa carpeta.
2. Al vincular la biblioteca, la app busca automáticamente un catálogo `Tiempos.json` y los tiempos de la instalación del Himnario original. **Buscar tiempos** repite la búsqueda. Si hace falta, **Importar tiempos** acepta un JSON con las marcas de cambio en milisegundos, por ejemplo `{"1":[24000,62000,98000]}`. Se necesita una marca por cada cambio de lámina.
3. Busca por número o título y elige **Solo letra**, **Instrumental** o **Cantado**. Pulsa **Proyectar** o **Añadir al programa**. **Silenciar audio** viene activado.

Con una pista y tiempos compatibles, el audio hace avanzar las láminas, incluso al iniciar un programa guardado de la misma biblioteca. Si faltan tiempos o la cantidad no coincide, puedes avanzar a mano. Las láminas se ajustan a toda el área de proyección, incluida la pantalla panorámica, y la cintilla queda debajo de la letra.

## Colaborar

Crea cada rama de trabajo a partir de desktop y abre tu pull request hacia desktop. El código de la ventana y la integración con WebView2 vive en esta carpeta. El proyecto copia hojas de estilo, fondos y componentes compartidos desde la raíz al compilar. Si cambias el HTML o los controladores de proyección, comprueba las dos versiones, porque cada una tiene sus propios archivos para esa parte.
