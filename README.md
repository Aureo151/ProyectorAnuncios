# ProyectorAnuncios

## Instalar la app de Windows

[Descargar el instalador 1.2.4 para Windows de 64 bits (.msi)](https://github.com/Aureo151/ProyectorAnuncios/releases/download/desktop-v1.2.4/Proyector-Anuncios-Windows-x64-1.2.4.msi). Abre el archivo descargado para instalar o actualizar la app.

A partir de la versión 1.0.2 puedes usar **Buscar actualizaciones** desde el panel.

El código de la app de Windows está en la rama **desktop**. Consulta la [guía de compilación y colaboración](desktop/README.md).

La versión 1.2.4 añade controles de volumen y de ventana, reproducción de solo audio con fondo en Música e Himnario, y selección de carpetas de música. El borrador del programa se renueva al cambiar el sábado de referencia. El itinerario agrupa los responsables para evitar una última diapositiva con un solo elemento. Videos ahora admite archivos locales y se retiró la integración con YouTube.

La versión 1.2.3 incorpora el nuevo panel minimalista, un programa y monitores más compactos, y los ajustes de proyección agrupados. Al cerrar un video de YouTube o terminar una presentación, el programa continúa con el siguiente elemento. Las letras del Himnario se precargan para evitar parpadeos en los cambios de lámina.

La versión 1.2.2 permite guardar, cargar y borrar programas con sus fotos, previsualizar los elementos del programa, ajustar el tamaño de los anuncios de texto y proyectar el Himnario a pantalla completa con detección automática de tiempos. También aumenta el tamaño de letra del panel, la bienvenida y la despedida. Consulta la [guía de proyección en Windows](desktop/README.md#probar-la-proyección).

La versión 1.2.1 incorporó la portada automática del itinerario, mensajes de bienvenida y despedida configurables, orden del programa por arrastre, la vista previa de la siguiente diapositiva, fondos personalizados y nuevos atajos de teclado.

En Windows, la 1.2.0 agrega **Himnario** para proyectar letras y reproducir las pistas instrumentales o cantadas de una biblioteca local. Los himnos se pueden añadir al **Programa del sábado**. Consulta cómo vincular la carpeta e importar tiempos en la [guía del Himnario del Proyector](desktop/README.md#himnario).

## Cómo abrir la versión web

El panel permite preparar y proyectar los anuncios, las fotos, el itinerario semanal y los versículos de la iglesia. **Programa del sábado** reúne ese contenido en el orden en que se quiere mostrar.

Descarga o clona el repositorio y abre [`index.html`](index.html) en Brave o Chrome. Conserva las carpetas `app` y `css` junto al HTML. La aplicación se ejecuta en el navegador, sin instalar XAMPP, un servidor ni una base de datos aparte.

1. Desde **Programa del sábado**, abre **Anuncios y Fotos**, **Itinerario** o **Biblia** para preparar el contenido.
2. Usa **Añadir al programa** y regresa a **Programa del sábado**. Puedes reordenar los elementos con **Subir** y **Bajar**.
3. Pulsa **Iniciar proyección** o **Empezar aquí**. Para avanzar y retroceder, usa los botones del panel o las flechas del teclado.

En el panel, `F9` pone la proyección en negro, `F10` vuelve a la pantalla de espera y `F11` limpia el texto proyectado.

### Segunda pantalla en Windows

Configura las pantallas de Windows en modo **Extender**. Para que **Proyectar** envíe el contenido a **Pantalla 2** en pantalla completa, abre el panel con un acceso directo a [`launch-projector.ps1`](app/windows/launch-projector.ps1). El panel queda disponible en el monitor principal. El acceso directo usa Brave si está instalado y Chrome como alternativa.

1. En el escritorio, haz clic derecho y elige **Nuevo → Acceso directo**.
2. Pega el siguiente comando y sustituye `C:\ruta\ProyectorAnuncios` por la ubicación de tu carpeta.

   ```text
   powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "C:\ruta\ProyectorAnuncios\app\windows\launch-projector.ps1"
   ```

3. Ponle **Proyector de Anuncios** de nombre. Abre ese acceso, elige **Pantalla 2** y pulsa **Proyectar**.

Si abres el HTML directamente, el navegador controla la ubicación y la pantalla completa según sus permisos. Puedes usar **Pantalla Completa en Proyector** si hace falta. Cada navegador usa sus propios datos locales. Si cambias de Chrome a Brave, vuelve a cargar el Excel y cualquier contenido que necesites en Brave.

## Itinerario de Excel

En **Itinerario → Elegir Excel**, importa un archivo `.xlsx`. La tabla debe incluir las columnas **Fecha** y **Predicador**. Las columnas adicionales se muestran como responsabilidades. Este es un ejemplo de cómo organizar una hoja con fechas completas.

| Fecha | Predicador | Anciano de turno | Cabina |
| --- | --- | --- | --- |
| 6/1/2027 | Persona A | Persona B | Persona C |
| 9/1/2027 | Persona D | Persona B | Persona C |

Si el Excel usa solo números de día, incluye una columna **Día**, encabezados con los meses y el año en el archivo o en la hoja. El importador reconoce celdas combinadas en las columnas de responsables y agrupa los cultos por la semana que termina el sábado. Si falta la columna **Diaconisa**, el campo aparece vacío y se puede completar al editar la semana.

**Editar** permite corregir predicadores y responsables. Los cambios se guardan en el navegador y el Excel original queda intacto. Si esa semana ya está en el programa, la corrección se refleja allí y también en la proyección en curso.

## Fondos de proyección

Usa **Fondo de proyección** en el panel para elegir Clásico, Lago de Atitlán, Amanecer desde el Acatenango o Semuc Champey. La selección se guarda en el navegador. Los paisajes incluyen el logo adventista en blanco y se usan en la bienvenida, los anuncios de texto, la Biblia y el itinerario de la versión web.

En Windows también están disponibles **Biblia abierta**, **Templo**, **Alabanza**, **Oración**, **Santa Cena** y **Servicio comunitario**. Al proyectar versículos, se aplica el fondo de Biblia automáticamente.

- Lago de Atitlán, The World Factbook, dominio público. [Foto original](https://commons.wikimedia.org/wiki/File:Lake_Atitlan_at_sunrise.jpg)
- Amanecer desde el Acatenango, Bex Walton, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). La foto se encuadra y oscurece al proyectar. [Foto original](https://commons.wikimedia.org/wiki/File:Sunrise_over_the_clouds_on_Acatenango.jpg)
- Semuc Champey, Lucía García González, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). [Foto original](https://commons.wikimedia.org/wiki/File:Semuc_Champey_natural_wonder.jpg)
- Logo en español, [sistema oficial de identidad adventista](https://www.adventist.design/downloads/logo/).

## Organización del código

El proyecto sigue MVC. Los modelos preparan y guardan datos, las vistas construyen la interfaz y los controladores conectan los botones con los datos y la proyección.

| Archivo | Responsabilidad |
| --- | --- |
| [`index.html`](index.html) | Contiene el panel y la pantalla del proyector. Carga los scripts en orden y entra en modo proyector con `?projector=1`. |
| [`css/styles.css`](css/styles.css) | Contiene los estilos propios, las animaciones, la cintilla y el diseño de las diapositivas del itinerario. |
| [`app/models/projectorModel.js`](app/models/projectorModel.js) | Maneja el estado de anuncios, fotos, Biblia, programa y proyección, junto con el almacenamiento del navegador. |
| [`app/models/scheduleModel.js`](app/models/scheduleModel.js) | Lee el Excel, agrupa los turnos por sábado y genera las diapositivas del itinerario. |
| [`app/views/panelView.js`](app/views/panelView.js) | Dibuja las tarjetas, los resultados bíblicos y el programa. |
| [`app/views/projectionView.js`](app/views/projectionView.js) | Usa el mismo generador de diapositivas para la vista previa y la ventana del proyector. |
| [`app/views/scheduleView.js`](app/views/scheduleView.js) | Muestra las semanas y el formulario para editar predicadores y responsables. |
| [`app/controllers/projectorController.js`](app/controllers/projectorController.js) | Conecta el panel con el modelo, ejecuta el programa y sincroniza las ventanas. |
| [`app/controllers/scheduleController.js`](app/controllers/scheduleController.js) | Maneja la selección del Excel y de la semana, la edición y el envío al programa. |
| [`app/vendor/`](app/vendor/) | Incluye una copia de SheetJS para leer el Excel localmente y [su licencia](app/vendor/SheetJS-LICENSE.txt). |

Al pulsar **Iniciar proyección**, el controlador convierte el programa en una sola lista de diapositivas. `projectSlides()` inicia la presentación y `broadcastLiveState()` envía la diapositiva activa, el modo de pantalla y la cintilla al proyector mediante `BroadcastChannel` o `postMessage`. La proyección y la vista previa se actualizan a partir de ese estado.

## Datos y conexión

| Dónde | Qué se guarda |
| --- | --- |
| `localStorage` | Anuncios de texto, itinerario importado y editado, programa y configuración de proyección. Las fotos predeterminadas se referencian por su ID. |
| `IndexedDB` | Fotos marcadas con **Conservar** y biblias completas descargadas o importadas. |
| Memoria del panel | Fotos nuevas de la sesión. Al cerrar o recargar el panel desaparecen, incluso si se habían añadido al programa. |

Usa **Conservar** para dejar una foto como predeterminada y **Dejar temporal** para que desaparezca al terminar la sesión. Los datos guardados pertenecen al navegador en el que se prepararon.

El lector de Excel está incluido en el proyecto. Tailwind, los íconos de Lucide y las fuentes de Google se cargan por internet. Las consultas en línea de RV1960 también requieren conexión.
