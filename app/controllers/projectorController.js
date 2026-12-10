(() => {
    'use strict';

    const {
      state, BIBLE_BOOKS, loadLibrary, getAllMediaItems, addPhotoFiles, addAnnouncement,
      removeMediaItem, saveServiceQueue, findBibleVerses, chunkBiblePassages, makeBibleVerseSlide, findAdjacentBibleVerse, fetchRV1960,
      saveBible, saveLiveState, restoreStoredLive, setPhotoRetention, endPhotoSession, setTargetScreen, setChurchName
    } = ProjectorModel;
    const { renderLivePreview, renderProjectorStage } = ProjectorProjectionView;
    const {
      showToast, renderAnnouncements, renderBibleResults, renderBibleSearchPending,
      renderBibleBooks, renderBibleChapters, renderBibleSelection, updateBibleDbStatus,
      renderServiceQueue, renderProjectorConnection, renderTickerToggle, renderCarouselToggle
    } = ProjectorPanelView;
    let carouselTimer = null;
    let bibleSearchId = 0;
    let loadingBibleSlide = null;

    // Canal de sincronización entre Control y Proyector
    let bc = null;
    try { bc = new BroadcastChannel('iasd-proyector-channel'); } catch (e) {}

    const nativeToken = new URLSearchParams(window.location.search).get('windowsProjection');
    const nativeMarker = /^[0-9a-f]{32}$/.test(nativeToken || '') ? 'IASD-' + nativeToken : '';
    let nativeRequest = 0;
    let projectorWin = null;
    let projectorReady = false;
    let pendingProjectorScreen = null;
    let screenDetails = null;
    let screenDetailsRequest = null;
    let warnedAboutFullscreen = false;

    function broadcastLiveState() {
      saveLiveState();
      const payload = { type: 'LIVE_UPDATE', live: state.live, churchName: state.churchName };
      if (window.electronAPI && window.electronAPI.sendLiveUpdate) {
        try { window.electronAPI.sendLiveUpdate(payload); } catch (e) {}
      }
      if (bc) {
        try { bc.postMessage(payload); } catch (e) {}
      }
      if (projectorWin && !projectorWin.closed) {
        try { projectorWin.postMessage(payload, '*'); } catch (e) {}
      }
      renderLivePreview(state.live, state.churchName);
      if (!document.getElementById('projectorScreen').classList.contains('hidden')) {
        renderProjectorStage(state.live, state.churchName);
      }
    }

    let electronProjectorOpen = false;

    function secondaryScreen() {
      return screenDetails?.screens.find(screen => !screen.isPrimary);
    }

    function updateProjectorConnDot() {
      const connected = electronProjectorOpen || Boolean(projectorWin && !projectorWin.closed);
      renderProjectorConnection(connected, secondaryScreen() || window.screen.isExtended || window.electronAPI);
    }

    async function loadScreenDetails() {
      if (screenDetails || !window.getScreenDetails) return;
      if (!screenDetailsRequest) {
        screenDetailsRequest = window.getScreenDetails().then(details => {
          screenDetails = details;
          details.addEventListener('screenschange', updateProjectorConnDot);
          updateProjectorConnDot();
        }, () => {}).finally(() => { screenDetailsRequest = null; });
      }
      await screenDetailsRequest;
    }

    async function preloadScreenDetails() {
      try {
        const permission = await navigator.permissions.query({ name: 'window-management' });
        if (permission.state === 'granted') await loadScreenDetails();
        permission.addEventListener('change', () => {
          if (permission.state === 'granted') loadScreenDetails();
          else {
            screenDetails = null;
            updateProjectorConnDot();
          }
        });
      } catch {}
    }

    function sendProjectorFullscreenRequest() {
      if (!projectorReady || !projectorWin || projectorWin.closed) return;
      if (nativeMarker) {
        projectorWin.postMessage({ type: 'PROJECTOR_NATIVE_FULLSCREEN', request: nativeRequest }, '*');
        return;
      }
      if (!pendingProjectorScreen) return;
      projectorWin.postMessage({ type: 'PROJECTOR_FULLSCREEN', bounds: pendingProjectorScreen }, '*');
      pendingProjectorScreen = null;
    }

    async function prepareProjectorWindow(target) {
      if (nativeMarker) {
        if (!projectorReady) { try { target.focus(); } catch {} }
        nativeRequest++;
        sendProjectorFullscreenRequest();
        return;
      }
      await loadScreenDetails();
      if (projectorWin !== target || target.closed || state.targetScreen !== 'secondary') return;
      const screen = secondaryScreen();
      if (!screen) return;
      pendingProjectorScreen = { left: screen.left, top: screen.top, width: screen.width, height: screen.height };
      if (!projectorReady) {
        try {
          target.moveTo(screen.left, screen.top);
          target.resizeTo(screen.width, screen.height);
        } catch {}
      }
      sendProjectorFullscreenRequest();
    }

    function enterLocalFullscreen() {
      document.getElementById('projectorScreen').classList.remove('hidden');
      document.getElementById('exitFullscreenBtn').classList.remove('hidden');
      renderProjectorStage(state.live, state.churchName);
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    }
    function exitLocalFullscreen() {
      document.getElementById('projectorScreen').classList.add('hidden');
      document.getElementById('exitFullscreenBtn').classList.add('hidden');
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    function openProjectorOnSecondaryScreen(silentIfBlocked = false) {
      if (state.targetScreen === 'primary') {
        enterLocalFullscreen();
        return true;
      }
      if (window.electronAPI && window.electronAPI.openProjector) {
        window.electronAPI.openProjector({ type: 'LIVE_UPDATE', live: state.live, churchName: state.churchName, targetScreen: state.targetScreen });
        electronProjectorOpen = true;
        updateProjectorConnDot();
        if (!silentIfBlocked) showToast('Proyectando en Pantalla 2 · Secundaria (HDMI).', 'success');
        return true;
      }
      if (projectorWin && !projectorWin.closed) {
        broadcastLiveState();
        updateProjectorConnDot();
        prepareProjectorWindow(projectorWin);
        return true;
      }
      const url = new URL(window.location.href);
      url.searchParams.set('projector', '1');
      const screen = secondaryScreen();
      const left = screen?.left ?? (window.screen.isExtended ? window.screen.availWidth : 80);
      const top = screen?.top ?? (window.screen.isExtended ? 0 : 80);
      const width = nativeMarker ? 900 : screen?.width ?? (window.screen.width || 1280);
      const height = nativeMarker ? 560 : screen?.height ?? (window.screen.height || 720);
      const features = `popup,left=${left},top=${top},width=${width},height=${height}`;

      projectorReady = false;
      pendingProjectorScreen = null;
      warnedAboutFullscreen = false;
      if (!nativeMarker) loadScreenDetails();
      projectorWin = window.open(url.href, 'IASDProjectorWindow', features);
      updateProjectorConnDot();
      if (!projectorWin) {
        if (!silentIfBlocked || navigator.userActivation?.hasBeenActive) {
          showToast('Permite las ventanas emergentes para abrir el proyector.', 'error');
        }
        return false;
      }

      prepareProjectorWindow(projectorWin);
      return true;
    }

    function projectSlides(slides, startIndex = 0, { bibleReading = false } = {}) {
      state.live.mode = 'slide';
      state.live.bibleReading = bibleReading;
      state.live.slides = slides;
      state.live.slideIndex = startIndex;
      broadcastLiveState();
      const userClick = navigator.userActivation?.isActive;
      if (!projectorWin || projectorWin.closed) {
        openProjectorOnSecondaryScreen(true);
      } else if (userClick && state.targetScreen === 'secondary') {
        prepareProjectorWindow(projectorWin);
      }
    }

    async function moveProjection(direction) {
      const live = state.live;
      if (live.mode !== 'slide') return;
      const current = live.slides[live.slideIndex];
      if (live.bibleReading && current?.bibleVerse) {
        if (loadingBibleSlide === current) return;
        loadingBibleSlide = current;
        const neighbor = await findAdjacentBibleVerse(current, direction);
        if (loadingBibleSlide !== current) return;
        loadingBibleSlide = null;
        if (state.live !== live || live.mode !== 'slide' || live.slides[live.slideIndex] !== current) return;
        if (!neighbor) {
          showToast('No hay otro versículo disponible en esa dirección para esta versión.', 'info');
          return;
        }
        live.slides = [neighbor];
        live.slideIndex = 0;
      } else {
        const index = live.slideIndex + direction;
        if (!live.slides[index]) return;
        live.slideIndex = index;
      }
      broadcastLiveState();
    }

    function updateProgram() {
      saveServiceQueue();
      renderServiceQueue(state.serviceQueue);
    }

    function programSchedule(week) {
      if (state.serviceQueue.some(item => item.scheduleDate === week.saturday)) return false;
      state.serviceQueue.push({
        label: ScheduleModel.weekLabel(week.saturday),
        sublabel: 'Itinerario semanal',
        scheduleDate: week.saturday,
        slides: ScheduleModel.makeSlides(week)
      });
      updateProgram();
      return true;
    }

    function refreshProgramWeeks(weeks) {
      const byDate = new Map(weeks.map(week => [week.saturday, week]));
      const items = state.serviceQueue.filter(item => byDate.has(item.scheduleDate));
      if (!items.length) return;
      for (const item of items) {
        item.slides = ScheduleModel.makeSlides(byDate.get(item.scheduleDate));
      }
      updateProgram();
    }

    function refreshProjectedWeek(slides) {
      const date = slides[0]?.saturday;
      if (!date) return;
      const matches = slide => slide.type === 'schedule' && slide.saturday === date;
      const start = state.live.slides.findIndex(matches);
      if (start < 0) return;
      let end = start + 1;
      while (end < state.live.slides.length && matches(state.live.slides[end])) end++;
      state.live.slides = [...state.live.slides.slice(0, start), ...slides, ...state.live.slides.slice(end)];
      if (state.live.slideIndex >= end) state.live.slideIndex += slides.length - (end - start);
      else if (state.live.slideIndex >= start) state.live.slideIndex = Math.min(state.live.slideIndex, start + slides.length - 1);
      broadcastLiveState();
    }

    function startProgram(index = 0) {
      const slides = state.serviceQueue.flatMap(item => item.slides);
      if (!slides.length) return;
      const offset = state.serviceQueue.slice(0, index).reduce((total, item) => total + item.slides.length, 0);
      if (carouselTimer) toggleCarousel();
      projectSlides(slides, offset);
    }

    function bindProjectionControls() {
      const backgroundSelect = document.getElementById('projectionBackgroundSelect');
      const savedBackground = state.live.background || '';
      if (Array.from(backgroundSelect.options).some(option => option.value === savedBackground)) {
        backgroundSelect.value = savedBackground;
      }
      backgroundSelect.addEventListener('change', () => {
        state.live.background = backgroundSelect.value;
        broadcastLiveState();
      });

      // Selector de Pantalla (Secundaria vs Principal)
      const screenSel = document.getElementById('screenTargetSelect');
      screenSel.value = state.targetScreen || 'secondary';
      screenSel.addEventListener('change', (e) => {
        setTargetScreen(e.target.value);
        pendingProjectorScreen = null;
        if (state.targetScreen === 'secondary' && !nativeMarker) loadScreenDetails();
        updateProjectorConnDot();
      });

      // Controles de Cintilla Horizontal
      if (!state.live.ticker) state.live.ticker = { enabled: false, text: '', speed: '18s', style: 'gold' };
      const tickerInput = document.getElementById('tickerTextInput');
      const tickerSpeed = document.getElementById('tickerSpeedSelect');
      const tickerStyle = document.getElementById('tickerStyleSelect');
      const tickerBtn = document.getElementById('btnToggleTicker');

      tickerInput.value = state.live.ticker.text || '';
      tickerSpeed.value = state.live.ticker.speed || '18s';
      tickerStyle.value = state.live.ticker.style || 'gold';
      renderTickerToggle(tickerBtn, !!state.live.ticker.enabled);

      tickerBtn.addEventListener('click', () => {
        const txt = tickerInput.value.trim();
        if (!state.live.ticker.enabled && !txt) {
          return showToast('Escribe primero el texto para la cintilla.', 'error');
        }
        state.live.ticker.text = txt;
        state.live.ticker.enabled = !state.live.ticker.enabled;
        renderTickerToggle(tickerBtn, !!state.live.ticker.enabled);
        broadcastLiveState();
      });
      tickerInput.addEventListener('input', () => {
        state.live.ticker.text = tickerInput.value;
        if (state.live.ticker.enabled) broadcastLiveState();
      });
      tickerSpeed.addEventListener('change', () => {
        state.live.ticker.speed = tickerSpeed.value;
        if (state.live.ticker.enabled) broadcastLiveState();
      });
      tickerStyle.addEventListener('change', () => {
        state.live.ticker.style = tickerStyle.value;
        if (state.live.ticker.enabled) broadcastLiveState();
      });
    }

    async function handlePhotoFiles(files) {
      const added = await addPhotoFiles(files);
      if (added) {
        renderAnnouncements(getAllMediaItems());
        showToast(`${added} foto(s) añadida(s) a esta sesión.`, 'success');
      }
    }

    async function searchBible(query) {
      const searchId = ++bibleSearchId;
      state.selectedVerses.clear();
      renderBibleSelection(0);
      const { title, results } = await findBibleVerses(query, state.bibleVersion, renderBibleSearchPending);
      if (searchId !== bibleSearchId) return;
      document.getElementById('bibleResultsTitle').textContent = title;
      state.currentBibleResults = results;
      renderBibleResults(state.currentBibleResults, state.selectedVerses, state.bibleVersion);
    }

    async function downloadFullRV1960() {
      const btn = document.getElementById('btnDownloadRV1960');
      btn.disabled = true;
      btn.innerHTML = `<span>Descargando RV1960...</span>`;
      try {
        const normalized = await fetchRV1960();
        await saveBible('RV1960', normalized);
        updateBibleDbStatus(state.bibles);
        showToast(`RV1960 completa descargada (${normalized.length} versículos offline).`, 'success');
      } catch (e) {
        showToast('No se pudo descargar RV1960 desde Bolls.life. Puedes importar un JSON local.', 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = `<i data-lucide="download-cloud" class="w-3.5 h-3.5"></i><span>Descargar RV1960 Offline</span>`;
        lucide.createIcons();
      }
    }

    // ==================== CARRUSEL AUTOMÁTICO ====================
    function toggleCarousel() {
      if (carouselTimer) {
        clearInterval(carouselTimer);
        carouselTimer = null;
        renderCarouselToggle(false);
        return;
      }
      const items = getAllMediaItems();
      if (!items.length) return showToast('Agrega al menos un anuncio o foto para el carrusel.', 'error');

      const sec = parseInt(document.getElementById('carouselInterval').value, 10) || 8;
      projectSlides(items, 0);
      carouselTimer = setInterval(() => {
        const currentItems = getAllMediaItems();
        if (!currentItems.length) return;
        const nextIdx = (state.live.slideIndex + 1) % currentItems.length;
        projectSlides(currentItems, nextIdx);
      }, sec * 1000);

      renderCarouselToggle(true);
      showToast(`Carrusel activo cada ${sec} segundos.`, 'success');
    }

    // ==================== INICIALIZACIÓN Y EVENTOS ====================
    async function init() {
      const urlParams = new URLSearchParams(window.location.search);
      const isProjectorWindow = urlParams.get('projector') === '1';
      if (nativeMarker && !isProjectorWindow) document.title += ` [${nativeMarker}-C]`;

      if (isProjectorWindow) {
        document.getElementById('operatorApp').classList.add('hidden');
        document.getElementById('projectorScreen').classList.remove('hidden');
        const fsBtn = document.getElementById('projectorWindowFsBtn');
        fsBtn.classList.remove('hidden');
        function syncFullscreenButton() {
          const windowsFullscreen = nativeMarker
            && Math.abs(window.innerWidth - window.screen.width) <= 2
            && Math.abs(window.innerHeight - window.screen.height) <= 2;
          fsBtn.classList.toggle('hidden', Boolean(document.fullscreenElement || windowsFullscreen || window.electronAPI?.onLiveUpdate));
        }

        async function enterProjectorFullscreen(bounds) {
          if (document.fullscreenElement) return true;
          if (bounds) {
            try {
              window.moveTo(bounds.left, bounds.top);
              window.resizeTo(bounds.width, bounds.height);
            } catch {}
          }
          try {
            await document.documentElement.requestFullscreen();
            return true;
          } catch {
            return false;
          }
        }

        document.addEventListener('fullscreenchange', syncFullscreenButton);
        if (nativeMarker) window.addEventListener('resize', syncFullscreenButton);
        fsBtn.addEventListener('click', () => enterProjectorFullscreen());
        syncFullscreenButton();
        window.addEventListener('message', async event => {
          if (!window.opener || event.source !== window.opener) return;
          if (nativeMarker && event.data?.type === 'PROJECTOR_NATIVE_FULLSCREEN' && Number.isInteger(event.data.request)) {
            document.title = `Proyector HDMI [${nativeMarker}-P-${event.data.request}]`;
            return;
          }
          if (event.data?.type !== 'PROJECTOR_FULLSCREEN') return;
          const fullscreen = await enterProjectorFullscreen(event.data.bounds);
          window.opener?.postMessage({ type: 'PROJECTOR_FULLSCREEN_RESULT', fullscreen }, '*');
        });

        let incomingVersion = 0;
        function applyIncomingUpdate(data) {
          if (data && data.type === 'LIVE_UPDATE') {
            incomingVersion++;
            state.live = data.live;
            state.churchName = data.churchName || state.churchName;
            renderProjectorStage(state.live, state.churchName);
          }
        }
        async function showStoredLive(live) {
          const version = ++incomingVersion;
          const restored = await restoreStoredLive(live);
          if (version !== incomingVersion) return;
          state.live = restored;
          renderProjectorStage(state.live, state.churchName);
        }

        const hasElectronUpdates = Boolean(window.electronAPI?.onLiveUpdate);
        if (hasElectronUpdates) {
          window.electronAPI.onLiveUpdate(applyIncomingUpdate);
          fsBtn.classList.add('hidden');
        }
        if (bc) bc.onmessage = (ev) => applyIncomingUpdate(ev.data);
        window.addEventListener('message', (ev) => applyIncomingUpdate(ev.data));
        if (!bc && !window.opener && !hasElectronUpdates) {
          window.addEventListener('storage', (ev) => {
            if (ev.key === 'iasd_live_state' && ev.newValue) {
              try { showStoredLive(JSON.parse(ev.newValue)); } catch (e) {}
            }
          });
        }
        showStoredLive(state.live);
        if (window.opener) {
          try { window.opener.postMessage({ type: 'PROJECTOR_READY' }, '*'); } catch (e) {}
          window.addEventListener('keydown', event => {
            if (state.live.mode !== 'slide' || !state.live.bibleReading) return;
            const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            if (!direction) return;
            event.preventDefault();
            try { window.opener.postMessage({ type: 'BIBLE_ARROW', direction }, '*'); } catch (e) {}
          });
        }
        lucide.createIcons();
        return;
      }

      window.addEventListener('message', (ev) => {
        if (ev.source === projectorWin && ev.data?.type === 'BIBLE_ARROW') {
          if (state.live.bibleReading && [-1, 1].includes(ev.data.direction)) moveProjection(ev.data.direction);
          return;
        }
        if (ev.source !== projectorWin || !projectorWin || projectorWin.closed) return;
        if (ev.data?.type === 'PROJECTOR_READY') {
          projectorReady = true;
          projectorWin.postMessage({ type: 'LIVE_UPDATE', live: state.live, churchName: state.churchName }, '*');
          sendProjectorFullscreenRequest();
        } else if (ev.data?.type === 'PROJECTOR_FULLSCREEN_RESULT' && !ev.data.fullscreen && !warnedAboutFullscreen) {
          warnedAboutFullscreen = true;
          showToast('El navegador pidió un clic en «Pantalla Completa en Proyector».', 'info');
        }
      });

      await loadLibrary();
      window.addEventListener('pagehide', () => {
        if (!endPhotoSession()) return;
        renderAnnouncements(getAllMediaItems());
        renderServiceQueue(state.serviceQueue);
        broadcastLiveState();
      });
      bindProjectionControls();
      if (!nativeMarker) preloadScreenDetails();

      document.getElementById('churchNameLabel').textContent = state.churchName;
      updateBibleDbStatus(state.bibles);
      renderAnnouncements(getAllMediaItems());
      renderServiceQueue(state.serviceQueue);
      renderLivePreview(state.live, state.churchName);
      ScheduleController.init({
        project(slides) {
          if (carouselTimer) toggleCarousel();
          projectSlides(slides);
        },
        queue: programSchedule,
        refresh(week) {
          refreshProgramWeeks([week]);
          refreshProjectedWeek(ScheduleModel.makeSlides(week));
        },
        importedWeeks: refreshProgramWeeks
      });

      // Poblar selector de libros
      const bookSel = document.getElementById('bibleBookSelect');
      renderBibleBooks(BIBLE_BOOKS);
      function updateChapterOptions() {
        const book = BIBLE_BOOKS.find(item => item.id === Number(bookSel.value)) || BIBLE_BOOKS[0];
        renderBibleChapters(book);
      }
      bookSel.addEventListener('change', updateChapterOptions);
      updateChapterOptions();
      searchBible('');

      // Tabs
      document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.tab;
          document.querySelectorAll('.tab-btn').forEach(b => {
            b.classList.remove('bg-adventist-blue', 'text-white', 'shadow');
            b.classList.add('text-slate-300');
            b.removeAttribute('aria-current');
          });
          btn.classList.add('bg-adventist-blue', 'text-white', 'shadow');
          btn.classList.remove('text-slate-300');
          btn.setAttribute('aria-current', 'true');
          document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
          document.getElementById(`tab-${target}`).classList.remove('hidden');
        });
      });

      document.querySelectorAll('[data-open-tab]').forEach(button => {
        button.addEventListener('click', () => {
          const tab = document.querySelector(`.tab-btn[data-tab="${button.dataset.openTab}"]`);
          tab.click();
          tab.focus();
        });
      });

      // Subida de fotos
      const photoInput = document.getElementById('photoUploadInput');
      const dropZone = document.getElementById('dropZone');
      photoInput.addEventListener('change', () => {
        const files = Array.from(photoInput.files);
        photoInput.value = '';
        handlePhotoFiles(files);
      });
      dropZone.addEventListener('click', () => photoInput.click());
      dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('border-amber-500'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('border-amber-500'));
      dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('border-amber-500');
        handlePhotoFiles(e.dataTransfer.files);
      });

      // Formulario Anuncio Texto
      const annForm = document.getElementById('textAnnouncementForm');
      document.getElementById('btnToggleNewTextForm').addEventListener('click', () => annForm.classList.toggle('hidden'));
      document.getElementById('btnCancelAnnForm').addEventListener('click', () => annForm.classList.add('hidden'));
      annForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const newAnn = {
          id: 'ann-' + Date.now(),
          type: 'text',
          dept: document.getElementById('annDept').value,
          schedule: document.getElementById('annSchedule').value.trim(),
          title: document.getElementById('annTitle').value.trim(),
          body: document.getElementById('annBody').value.trim(),
          theme: document.getElementById('annTheme').value
        };
        addAnnouncement(newAnn);
        annForm.reset();
        annForm.classList.add('hidden');
        renderAnnouncements(getAllMediaItems());
        showToast('Anuncio guardado.', 'success');
      });

      // Acciones en tarjetas de anuncios
      const pendingMedia = new Set();
      document.getElementById('announcementsGrid').addEventListener('click', async (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        const id = button.dataset.id;
        const items = getAllMediaItems();
        const index = items.findIndex(item => item.id === id);
        if (index === -1 || pendingMedia.has(id)) return;
        const item = items[index];
        const action = button.dataset.action;

        if (action === 'project-item') {
          if (carouselTimer) toggleCarousel();
          projectSlides(items, index);
          return;
        }
        if (action === 'queue-item') {
          state.serviceQueue.push({ label: item.title, sublabel: item.type === 'photo' ? 'Fotografía' : item.dept, slides: [item] });
          updateProgram();
          showToast('Añadido a Programa del sábado.', 'success');
          return;
        }

        pendingMedia.add(id);
        button.disabled = true;
        try {
          if (action === 'retain-photo') {
            const retained = !item.retained;
            if (await setPhotoRetention(item, retained)) {
              showToast(retained ? 'Foto conservada como predeterminada.' : 'Foto disponible solo en esta sesión.', 'success');
            } else {
              showToast('No se pudo cambiar cómo se guarda la foto.', 'error');
            }
          } else if (action === 'delete-item') {
            if (!await removeMediaItem(item)) {
              showToast('No se pudo eliminar la foto.', 'error');
            } else if (item.type === 'photo') {
              renderServiceQueue(state.serviceQueue);
              broadcastLiveState();
            }
          }
        } finally {
          pendingMedia.delete(id);
          renderAnnouncements(getAllMediaItems());
          document.querySelector(`#announcementsGrid [data-id="${id}"][data-action="${action}"]`)?.focus();
        }
      });

      document.getElementById('btnToggleCarousel').addEventListener('click', toggleCarousel);

      // Biblia eventos
      document.getElementById('bibleVersionSelect').addEventListener('change', (e) => {
        state.bibleVersion = e.target.value;
        searchBible(document.getElementById('bibleSearchInput').value);
      });
      document.getElementById('btnBibleSearch').addEventListener('click', () => searchBible(document.getElementById('bibleSearchInput').value));
      document.getElementById('bibleSearchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchBible(e.target.value);
      });
      document.getElementById('btnLoadChapter').addEventListener('click', () => {
        const b = BIBLE_BOOKS.find(x => x.id === parseInt(bookSel.value, 10));
        const ch = document.getElementById('bibleChapterSelect').value;
        const q = `${b.name} ${ch}`;
        document.getElementById('bibleSearchInput').value = q;
        searchBible(q);
      });
      document.getElementById('btnDownloadRV1960').addEventListener('click', downloadFullRV1960);

      // Importar JSON local de Biblia
      document.getElementById('bibleJsonImport').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const raw = JSON.parse(text);
          let normalized = [];
          if (Array.isArray(raw)) {
            normalized = raw.map(v => ({
              book: v.book || v.bookid || 1,
              chapter: v.chapter || 1,
              verse: v.verse || 1,
              text: String(v.text || '').replace(/<[^>]+>/g, '').trim()
            }));
          } else if (raw && typeof raw === 'object') {
            // Soporte para formatos { books: [...] }
            showToast('Formato JSON reconocido parcialmente; usa formato lista [{book, chapter, verse, text}].', 'info');
          }
          if (normalized.length > 100) {
            const ver = state.bibleVersion;
            await saveBible(ver, normalized);
            updateBibleDbStatus(state.bibles);
            showToast(`Biblia ${ver} importada (${normalized.length} versículos).`, 'success');
          } else {
            showToast('El archivo JSON no contiene suficientes versículos válidos.', 'error');
          }
        } catch (err) {
          showToast('Error al leer el archivo JSON.', 'error');
        }
      });

      // Acciones en Resultados de Biblia
      document.getElementById('bibleResultsList').addEventListener('click', (e) => {
        const toggleEl = e.target.closest('[data-action="toggle-verse"]');
        if (toggleEl) {
          const idx = parseInt(toggleEl.dataset.idx, 10);
          if (state.selectedVerses.has(idx)) state.selectedVerses.delete(idx);
          else state.selectedVerses.add(idx);
          renderBibleSelection(state.selectedVerses.size);
          renderBibleResults(state.currentBibleResults, state.selectedVerses, state.bibleVersion);
          return;
        }
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.idx, 10);
        const v = state.currentBibleResults[idx];
        if (!v) return;
        const slides = [makeBibleVerseSlide(v, state.bibleVersion)];
        if (btn.dataset.action === 'project-verse') {
          if (carouselTimer) toggleCarousel();
          projectSlides(slides, 0, { bibleReading: true });
        } else if (btn.dataset.action === 'queue-verse') {
          state.serviceQueue.push({ label: `${v.bookName} ${v.chapter}:${v.verse}`, sublabel: `Biblia ${state.bibleVersion}`, slides });
          updateProgram();
          showToast('Versículo añadido a Programa del sábado.', 'success');
        }
      });

      document.getElementById('btnProjectSelectedRange').addEventListener('click', () => {
        const chosen = Array.from(state.selectedVerses).sort((a, b) => a - b).map(i => state.currentBibleResults[i]).filter(Boolean);
        if (!chosen.length) return;
        const slides = chunkBiblePassages(chosen, chosen[0].bookName, chosen[0].chapter, state.bibleVersion);
        if (carouselTimer) toggleCarousel();
        if (chosen.length === 1) {
          projectSlides([makeBibleVerseSlide(chosen[0], state.bibleVersion)], 0, { bibleReading: true });
        } else {
          projectSlides(slides, 0);
        }
      });

      document.getElementById('btnStartProgram').addEventListener('click', () => startProgram());
      document.getElementById('serviceQueueList').addEventListener('click', event => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        const index = Number(button.dataset.idx);
        const item = state.serviceQueue[index];
        if (!item) return;
        const action = button.dataset.action;
        if (action === 'project-queue') {
          startProgram(index);
        } else if (action === 'remove-queue') {
          state.serviceQueue.splice(index, 1);
          updateProgram();
          const next = Math.min(index, state.serviceQueue.length - 1);
          const focus = document.querySelector(`#serviceQueueList [data-action="remove-queue"][data-idx="${next}"]`)
            || document.querySelector('[data-open-tab="schedule"]');
          focus.focus();
        } else {
          const next = index + (action === 'move-up' ? -1 : 1);
          if (!state.serviceQueue[next]) return;
          [state.serviceQueue[index], state.serviceQueue[next]] = [state.serviceQueue[next], item];
          updateProgram();
          const row = document.getElementById('serviceQueueList').children[next];
          (row.querySelector(`[data-action="${action}"]:enabled`) || row.querySelector('[data-action="project-queue"]')).focus();
        }
      });
      document.getElementById('btnClearQueue').addEventListener('click', () => {
        state.serviceQueue = [];
        updateProgram();
        document.querySelector('[data-open-tab="schedule"]').focus();
      });

      // Controles en Vivo y Proyector
      document.getElementById('btnBlackout').addEventListener('click', () => { state.live.mode = 'blackout'; broadcastLiveState(); });
      document.getElementById('btnStandby').addEventListener('click', () => { state.live.mode = 'standby'; broadcastLiveState(); });
      document.getElementById('btnClearText').addEventListener('click', () => { state.live.mode = 'clear'; broadcastLiveState(); });

      document.getElementById('btnPrevSlide').addEventListener('click', () => moveProjection(-1));
      document.getElementById('btnNextSlide').addEventListener('click', () => moveProjection(1));

      document.querySelectorAll('.font-size-btn').forEach(b => {
        b.addEventListener('click', () => {
          state.live.fontSize = b.dataset.font;
          document.querySelectorAll('.font-size-btn').forEach(x => {
            x.classList.remove('bg-amber-600', 'text-white', 'font-semibold');
            x.classList.add('bg-slate-800', 'text-slate-300');
          });
          b.classList.add('bg-amber-600', 'text-white', 'font-semibold');
          b.classList.remove('bg-slate-800', 'text-slate-300');
          broadcastLiveState();
        });
      });

      document.getElementById('btnOpenProjectorWindow').addEventListener('click', () => {
        openProjectorOnSecondaryScreen(false);
      });
      setInterval(updateProjectorConnDot, 2000);


      document.getElementById('btnFullscreenLocal').addEventListener('click', enterLocalFullscreen);
      document.getElementById('exitFullscreenBtn').addEventListener('click', exitLocalFullscreen);

      // Modal Nombre de Iglesia
      const modal = document.getElementById('churchModal');
      document.getElementById('editChurchNameBtn').addEventListener('click', () => {
        document.getElementById('churchNameInput').value = state.churchName;
        modal.classList.remove('hidden');
      });
      document.getElementById('btnCloseChurchModal').addEventListener('click', () => modal.classList.add('hidden'));
      document.getElementById('btnSaveChurchName').addEventListener('click', () => {
        const val = document.getElementById('churchNameInput').value.trim();
        if (val) {
          setChurchName(val);
          document.getElementById('churchNameLabel').textContent = val;
          broadcastLiveState();
        }
        modal.classList.add('hidden');
      });

      // Atajos de Teclado
      window.addEventListener('keydown', (e) => {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); document.getElementById('btnNextSlide').click(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); document.getElementById('btnPrevSlide').click(); }
        else if (e.key === 'F9') { e.preventDefault(); document.getElementById('btnBlackout').click(); }
        else if (e.key === 'F10') { e.preventDefault(); document.getElementById('btnStandby').click(); }
        else if (e.key === 'F11') { e.preventDefault(); document.getElementById('btnClearText').click(); }
        else if (e.key === 'Escape') exitLocalFullscreen();
      });

      lucide.createIcons();
    }

    window.addEventListener('DOMContentLoaded', init);
})();
