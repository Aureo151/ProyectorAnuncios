(() => {
    'use strict';

    const {
      state, BIBLE_BOOKS, loadLibrary, getAllMediaItems, addPhotoFiles, addAnnouncement,
      removeMediaItem, saveServiceQueue, findBibleVerses, chunkBiblePassages, makeBibleVerseSlide, findAdjacentBibleVerse, fetchRV1960,
      saveBible, saveLiveState, restoreStoredLive, setPhotoRetention, endPhotoSession, setTargetScreen, setChurchName,
      withScheduleCovers, selectBackground, addBackground, removeBackground,
      savableProgramItems, saveNamedProgram, loadNamedProgram, deleteNamedProgram
    } = ProjectorModel;
    const { renderAnnouncementDraft, renderLivePreview: renderCurrentPreview, renderNextPreview, renderProjectorStage, clearPreviewStage } = ProjectorProjectionView;
    const {
      showToast, renderAnnouncements, renderBibleResults, renderBibleSearchPending,
      renderBibleBooks, renderBibleChapters, updateBibleDbStatus,
      renderServiceQueue: renderQueueRows, renderProjectorConnection, renderTickerToggle, renderCarouselToggle
    } = ProjectorPanelView;
    let carouselTimer = null;
    let bibleSearchId = 0;
    let loadingBibleSlide = null;

    const desktop = window.desktopProjection;
    let outputConnected = false;
    let powerPointActive = false;
    let externalSlideFinished = false;
    let biblePreview;
    let selectedProgramItem = null;
    let programPreviewIndex = 0;
    let refreshAnnouncementDraft = () => {};
    const slideKeys = new Map([['ArrowLeft', -1], ['PageUp', -1], ['ArrowRight', 1], ['PageDown', 1]]);
    const extraPresentationKeys = new Map([['ArrowUp', -1], ['ArrowDown', 1]]);

    function slideDirection(event, presenting) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.defaultPrevented) return;
      if (event.key === ' ') {
        return event.target?.closest?.('button, a, summary, input, textarea, select, audio, video, [contenteditable="true"]') ? undefined : 1;
      }
      return slideKeys.get(event.key) || (presenting && extraPresentationKeys.get(event.key));
    }

    function updateProjectorConnDot() {
      const connected = outputConnected || powerPointActive;
      renderProjectorConnection(connected, desktop);
      if (state.targetScreen === 'primary' && !powerPointActive) {
        document.getElementById('targetScreenBadge').textContent = 'Pantalla 1 · Local';
      }
      document.getElementById('btnCloseDesktopProjector').disabled = !connected;
    }

    function livePayload() {
      return { type: 'LIVE_UPDATE', live: state.live, churchName: state.churchName };
    }

    function currentPowerPoint() {
      const { mode, slides, slideIndex } = state.live;
      const slide = slides[slideIndex];
      return mode === 'slide' && slide?.type === 'powerpoint' ? slide : null;
    }

    function updateExternalControls() {
      const returnButton = document.getElementById('returnFromPowerPoint');
      returnButton.classList.toggle('hidden', !powerPointActive);
      returnButton.textContent = state.live.slides[state.live.slideIndex + 1] ? 'Terminar presentación y continuar' : 'Volver a Bienvenidos';
      if (powerPointActive) {
        document.getElementById('liveStatusLabel').textContent = 'PowerPoint en pantalla 2';
        document.getElementById('btnPrevSlide').disabled = false;
        document.getElementById('btnNextSlide').disabled = false;
      } else if (externalSlideFinished) {
        document.getElementById('btnPrevSlide').disabled = state.live.slideIndex === 0;
        document.getElementById('btnNextSlide').disabled = state.live.slideIndex >= state.live.slides.length - 1;
      }
    }

    function renderLivePreview(live, churchName) {
      renderCurrentPreview(live, churchName);
      const current = live.slides[live.slideIndex];
      const playing = live.mode === 'slide' && live.inProgram;
      for (const row of document.querySelectorAll('#serviceQueueList [data-queue-index]')) {
        const item = state.serviceQueue[Number(row.dataset.queueIndex)];
        row.classList.toggle('queue-on-air', Boolean(playing && item?.slides.some(slide => slide === current || (slide.id && slide.id === current?.id))));
      }
      renderSecondaryPreview(live, churchName);
    }

    function renderSecondaryPreview(live = state.live, churchName = state.churchName) {
      const selected = selectedProgramItem && state.serviceQueue.includes(selectedProgramItem);
      document.getElementById('secondaryPreviewPanel').classList.toggle('previewing-program', Boolean(selected));
      document.getElementById('nextPreviewHeading').textContent = selected ? 'Vista previa' : 'Siguiente diapositiva';
      document.getElementById('programPreviewControls').classList.toggle('hidden', !selected);
      if (selected) {
        const slides = selectedProgramItem.slides;
        programPreviewIndex = Math.min(programPreviewIndex, slides.length - 1);
        renderNextPreview(churchName, { ...live, mode: 'slide', slides, slideIndex: programPreviewIndex }, selectedProgramItem.label);
        document.getElementById('programPreviewCount').textContent = `${programPreviewIndex + 1} / ${slides.length}`;
        document.getElementById('programPreviewPrev').disabled = programPreviewIndex === 0;
        document.getElementById('programPreviewNext').disabled = programPreviewIndex === slides.length - 1;
        return;
      }
      const current = live.slides[live.slideIndex];
      if (live.mode === 'slide' && live.bibleReading && current?.bibleVerse) {
        if (biblePreview?.current !== current) {
          const pending = { current, ready: false };
          biblePreview = pending;
          findAdjacentBibleVerse(current, 1).then(slide => {
            pending.slide = slide;
          }).catch(() => {}).finally(() => {
            pending.ready = true;
            if (biblePreview === pending) renderSecondaryPreview();
          });
        }
        const next = biblePreview.slide;
        renderNextPreview(churchName, next ? { ...live, slides: [next], slideIndex: 0 } : null,
          next?.reference || (biblePreview.ready ? 'Sin versículo siguiente disponible' : 'Buscando siguiente versículo…'));
        return;
      }
      biblePreview = null;
      const index = live.slideIndex + 1;
      const next = (live.mode === 'slide' || externalSlideFinished) && live.slides[index];
      const title = next && (next.kind === 'closing' ? live.closingText || 'Dios los bendiga' : next.kind === 'welcome' ? live.welcomeText || 'Bienvenidos' : next.reference || next.title || 'Diapositiva siguiente');
      renderNextPreview(churchName, next ? { ...live, mode: 'slide', slideIndex: index } : null,
        next ? `${powerPointActive ? 'Después de PowerPoint · ' : ''}${title}` : live.mode === 'slide' ? 'Fin del contenido' : 'Sin proyección en curso');
    }

    function broadcastLiveState() {
      saveLiveState();
      desktop.sendLiveUpdate(livePayload());
      renderLivePreview(state.live, state.churchName);
      updateExternalControls();
      refreshAnnouncementDraft();
      if (!document.getElementById('projectorScreen').classList.contains('hidden')) {
        renderProjectorStage(state.live, state.churchName);
      }
      const slide = state.live.mode === 'slide' && state.live.slides[state.live.slideIndex];
      const isVideo = slide?.type === 'video';
      if (!isVideo && !slide?.audioUrl && document.getElementById('localMusicPlayer').paused) {
        document.getElementById('mediaProgress').hidden = true;
        document.getElementById('remainingTime').textContent = '';
      }
      document.getElementById('toggleLocalVideo').disabled = !isVideo;
      document.getElementById('toggleHymnAudio').hidden = !(slide?.type === 'hymn' && slide.audioUrl);
      if (isVideo || slide?.type === 'hymn' && slide.audioUrl) document.getElementById('localMusicPlayer').pause();
    }

    function setProjectionMode(mode) {
      const leavePowerPoint = powerPointActive || currentPowerPoint();
      externalSlideFinished = mode === 'standby' && Boolean(currentPowerPoint());
      state.live.mode = mode;
      clearProgramPreview();
      broadcastLiveState();
      if (leavePowerPoint) desktop.openProjector(livePayload());
    }

    function closeDesktopProjector() {
      const resetPresentation = externalSlideFinished || currentPowerPoint();
      externalSlideFinished = false;
      if (resetPresentation) {
        state.live.mode = 'standby';
        broadcastLiveState();
      }
      desktop.closeProjector();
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
      ProjectorProjectionView.stopStageHymnAudio();
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    function openProjectorOnSecondaryScreen() {
      if (state.targetScreen === 'primary') {
        enterLocalFullscreen();
        return;
      }
      desktop.openProjector(livePayload());
    }

    function presentCurrentSlide({ open = false } = {}) {
      broadcastLiveState();
      const presentation = currentPowerPoint();
      if (presentation) {
        exitLocalFullscreen();
        desktop.startPowerPoint(presentation.id);
        return;
      }
      if (powerPointActive) desktop.stopPowerPoint();
      if (open && (state.targetScreen === 'secondary' || document.getElementById('projectorScreen').classList.contains('hidden'))) {
        openProjectorOnSecondaryScreen();
      }
    }

    function continueAfterExternalSlide() {
      const live = state.live;
      if (!currentPowerPoint() || !live.slides[live.slideIndex + 1]) return false;
      clearProgramPreview();
      externalSlideFinished = false;
      live.slideIndex++;
      presentCurrentSlide({ open: true });
      return true;
    }

    function finishExternalSlide() {
      if (!continueAfterExternalSlide()) setProjectionMode('standby');
    }

    function projectSlides(slides, startIndex = 0, { bibleReading = false, inProgram = false } = {}) {
      clearProgramPreview();
      externalSlideFinished = false;
      state.live.mode = 'slide';
      state.live.bibleReading = bibleReading;
      state.live.inProgram = inProgram;
      state.live.programWeek = inProgram ? state.draftWeek : null;
      state.live.slides = slides;
      state.live.slideIndex = startIndex;
      state.live.playbackRun = (state.live.playbackRun || 0) + 1;
      presentCurrentSlide({ open: true });
    }

    async function moveProjection(direction) {
      clearProgramPreview();
      if (powerPointActive) {
        desktop.movePowerPoint(direction);
        return;
      }
      const live = state.live;
      if (externalSlideFinished) {
        const index = live.slideIndex + direction;
        if (!live.slides[index]) return;
        externalSlideFinished = false;
        live.mode = 'slide';
        live.slideIndex = index;
        presentCurrentSlide({ open: true });
        return;
      }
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
        if (!live.slides[index]) {
          if (direction > 0 && current?.type === 'hymn') setProjectionMode('standby');
          return;
        }
        if (current?.type === 'hymn' && live.slides[index].id === current.id && Number.isInteger(live.slides[index].cueMs))
          live.hymnSeekRun = (live.hymnSeekRun ?? 0) + 1;
        live.slideIndex = index;
      }
      presentCurrentSlide();
    }

    function renderServiceQueue(queue) {
      renderQueueRows(queue);
      document.getElementById('draftDate').textContent = ScheduleModel.weekLabel(state.draftWeek);
      const saved = queue.length && state.savedPrograms.find(program => program.welcome === Boolean(state.live.includeProgramWelcome) &&
        program.closing === (state.live.includeProgramClosing !== false) && program.items.length === queue.length &&
        JSON.stringify(program.items) === JSON.stringify(savableProgramItems()));
      document.getElementById('draftName').textContent = saved?.name || (queue.length ? 'Borrador' : 'Sin contenido');
      const rows = document.getElementById('serviceQueueList').children;
      queue.forEach((item, index) => {
        const row = rows[index];
        row.dataset.queueIndex = index;
        row.draggable = true;
        const main = row.firstElementChild;
        main.classList.add('queue-item-main');
        main.firstElementChild.classList.add('queue-item-index');
        row.lastElementChild.classList.add('queue-item-actions');
        const handle = document.createElement('span');
        handle.draggable = false;
        handle.className = 'queue-drag-handle shrink-0 rounded-md px-1.5 py-1 text-xl leading-none text-slate-400 hover:bg-slate-800 hover:text-amber-300';
        handle.title = 'Arrastra para cambiar el orden';
        handle.setAttribute('aria-hidden', 'true');
        handle.textContent = '⠿';
        main.prepend(handle);
        const thumbnail = document.createElement('span');
        thumbnail.className = 'queue-item-icon';
        thumbnail.setAttribute('aria-hidden', 'true');
        const first = item.slides[0];
        const source = first?.type === 'photo' ? first.dataUrl : !first?.audioOnly && ['hymn', 'presentation'].includes(first?.type) ? first.url : '';
        if (source) {
          const image = document.createElement('img');
          image.src = source;
          image.alt = '';
          image.loading = 'lazy';
          image.draggable = false;
          thumbnail.append(image);
        } else {
          const icons = { text: 'megaphone', bible: 'book-open', schedule: 'calendar-days', 'schedule-cover': 'calendar-days', video: 'video', powerpoint: 'presentation', hymn: 'music', photo: 'image', 'program-card': 'sparkles' };
          const icon = document.createElement('i');
          icon.setAttribute('data-lucide', icons[first?.type] || 'presentation');
          thumbnail.append(icon);
        }
        handle.after(thumbnail);
        const title = row.querySelector('p');
        const previewButton = document.createElement('button');
        previewButton.type = 'button';
        previewButton.className = `${title.className} text-left hover:text-amber-300`;
        previewButton.textContent = title.textContent;
        previewButton.dataset.action = 'preview-queue';
        previewButton.dataset.idx = index;
        previewButton.title = 'Ver elemento en vista previa';
        title.replaceWith(previewButton);
        const play = row.querySelector('[data-action="project-queue"]');
        play.title = 'Empezar aquí';
        play.setAttribute('aria-label', `Empezar aquí: ${item.label}`);
        play.innerHTML = '<i data-lucide="play" class="h-4 w-4" aria-hidden="true"></i>';
      });
      lucide.createIcons();
      if (selectedProgramItem && !queue.includes(selectedProgramItem)) selectedProgramItem = null;
      markProgramPreview();
      renderLivePreview(state.live, state.churchName);
      updateSavedProgramButtons();
    }

    function markProgramPreview() {
      for (const row of document.querySelectorAll('#serviceQueueList [data-queue-index]')) {
        const selected = state.serviceQueue[Number(row.dataset.queueIndex)] === selectedProgramItem;
        row.classList.toggle('queue-preview-selected', selected);
        row.querySelector('[data-action="preview-queue"]').setAttribute('aria-pressed', String(selected));
      }
    }

    function selectProgramPreview(item) {
      selectedProgramItem = item;
      programPreviewIndex = 0;
      markProgramPreview();
      renderSecondaryPreview();
    }

    function clearProgramPreview() {
      if (selectedProgramItem) selectProgramPreview(null);
    }

    function updateSavedProgramButtons() {
      const select = document.getElementById('savedProgramSelect');
      const busy = document.getElementById('saveProgramForm').dataset.busy === 'true';
      document.getElementById('btnLoadProgram').disabled = busy || !select.value;
      document.getElementById('btnDeleteProgram').disabled = busy || !select.value;
      document.getElementById('btnSaveProgram').disabled = busy || !state.serviceQueue.length;
      select.disabled = busy;
    }

    function bindSavedPrograms() {
      const select = document.getElementById('savedProgramSelect');
      const name = document.getElementById('programName');
      const form = document.getElementById('saveProgramForm');
      const selection = () => state.savedPrograms.find(program => program.id === select.value);
      function render(id = select.value) {
        select.replaceChildren(new Option('Elegir programa…', ''), ...[...state.savedPrograms].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(program => new Option(program.name, program.id)));
        select.value = state.savedPrograms.some(program => program.id === id) ? id : '';
        updateSavedProgramButtons();
      }
      function busy(value) {
        form.dataset.busy = String(value);
        updateSavedProgramButtons();
      }
      select.addEventListener('change', () => {
        name.value = selection()?.name || '';
        updateSavedProgramButtons();
      });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const title = name.value.trim();
        if (!title || form.dataset.busy === 'true') return;
        const items = savableProgramItems();
        if (!items.length) return showToast('No hay contenido que se pueda guardar. Los videos locales y las presentaciones son temporales.', 'error');
        const existing = state.savedPrograms.find(program => program.name.toLocaleLowerCase('es') === title.toLocaleLowerCase('es'));
        const skipped = state.serviceQueue.length - items.length;
        if ((existing || skipped) && !window.confirm(`${existing ? `¿Reemplazar el programa «${existing.name}»? ` : ''}${skipped ? `Los ${skipped} elementos temporales no se guardarán. ` : ''}¿Continuar?`)) return;
        busy(true);
        try {
          const program = await saveNamedProgram(title, existing);
          if (!program) return showToast('No se pudo guardar el programa.', 'error');
          render(program.id);
          name.value = program.name;
          renderServiceQueue(state.serviceQueue);
          showToast('Programa guardado.', 'success');
        } finally { busy(false); }
      });
      document.getElementById('btnLoadProgram').addEventListener('click', async () => {
        const program = selection();
        if (!program || form.dataset.busy === 'true') return;
        if (state.serviceQueue.length && !window.confirm(`¿Cargar «${program.name}» y reemplazar el programa actual?`)) return;
        busy(true);
        try {
          const items = await loadNamedProgram(program);
          if (!items.length) return showToast('No se encontró contenido disponible en este programa.', 'error');
          state.serviceQueue = items;
          state.live.includeProgramWelcome = document.getElementById('includeProgramWelcome').checked = program.welcome;
          state.live.includeProgramClosing = document.getElementById('includeProgramClosing').checked = program.closing;
          saveLiveState();
          updateProgram();
          showToast(items.length === program.items.length ? 'Programa cargado.' : 'Programa cargado; algunas fotos ya no están disponibles.', 'info');
        } finally { busy(false); }
      });
      document.getElementById('btnDeleteProgram').addEventListener('click', async () => {
        const program = selection();
        if (!program || form.dataset.busy === 'true' || !window.confirm(`¿Borrar el programa guardado «${program.name}»?`)) return;
        busy(true);
        try {
          if (!await deleteNamedProgram(program)) return showToast('No se pudo borrar el programa.', 'error');
          name.value = '';
          render('');
          renderServiceQueue(state.serviceQueue);
          showToast('Programa borrado.', 'success');
        } finally { busy(false); }
      });
      render();
    }

    function moveQueueItem(from, to) {
      if (from === to || !state.serviceQueue[from] || !state.serviceQueue[to]) return;
      const [item] = state.serviceQueue.splice(from, 1);
      state.serviceQueue.splice(to, 0, item);
      updateProgram();
    }

    function bindQueueDrag() {
      const list = document.getElementById('serviceQueueList');
      let source = null;
      function clearMarks() {
        for (const row of list.children) row.classList.remove('queue-drop-before', 'queue-drop-after');
      }
      function finish() {
        source?.classList.remove('queue-dragging');
        source = null;
        clearMarks();
      }
      list.addEventListener('dragstart', event => {
        if (event.target.closest('.queue-item-actions')) return event.preventDefault();
        source = event.target.closest('[data-queue-index]');
        if (!source) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', source.dataset.queueIndex);
        source.classList.add('queue-dragging');
      });
      list.addEventListener('dragover', event => {
        if (!source) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        clearMarks();
        const row = event.target.closest('[data-queue-index]');
        if (!row || row === source) return;
        const box = row.getBoundingClientRect();
        row.classList.add(event.clientY < box.top + box.height / 2 ? 'queue-drop-before' : 'queue-drop-after');
      });
      list.addEventListener('drop', event => {
        if (!source) return;
        event.preventDefault();
        const row = event.target.closest('[data-queue-index]');
        if (row && row !== source && source.isConnected) {
          const from = Number(source.dataset.queueIndex);
          const box = row.getBoundingClientRect();
          const insert = Number(row.dataset.queueIndex) + (event.clientY >= box.top + box.height / 2 ? 1 : 0);
          moveQueueItem(from, insert - (from < insert ? 1 : 0));
        }
        finish();
      });
      list.addEventListener('dragleave', event => { if (!list.contains(event.relatedTarget)) clearMarks(); });
      list.addEventListener('dragend', finish);
    }

    function updateProgram() {
      saveServiceQueue();
      renderServiceQueue(state.serviceQueue);
    }

    function showMediaProgress({ id, run, elapsed, duration, music }) {
      const live = state.live;
      const current = live.mode === 'slide' && live.slides[live.slideIndex];
      if (music ? document.getElementById('localMusicPlayer').paused : current?.id !== id || live.playbackRun !== run) return;
      const progress = document.getElementById('mediaProgress');
      progress.hidden = false;
      progress.value = elapsed;
      progress.max = duration;
      const seconds = Math.max(0, Math.ceil(duration - elapsed));
      document.getElementById('remainingTime').textContent = '-' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }

    function finishMedia({ id, run, index }) {
      const live = state.live;
      const slide = live.slides[live.slideIndex];
      if (live.mode !== 'slide' || run !== live.playbackRun || slide?.id !== id ||
          !['hymn', 'video'].includes(slide.type) || (slide.type === 'video' && index !== live.slideIndex)) return;
      let next = live.slideIndex + 1;
      while (slide.type === 'hymn' && live.slides[next]?.type === 'hymn' && live.slides[next].id === id) next++;
      if (!live.inProgram || !live.slides[next]) return setProjectionMode('standby');
      clearProgramPreview();
      live.slideIndex = next;
      presentCurrentSlide();
    }

    function applyHymnCue({ id, run, seekRun, index }) {
      const live = state.live;
      const current = live.slides[live.slideIndex];
      const target = live.slides[index];
      if (live.mode !== 'slide' || index === live.slideIndex || (live.playbackRun ?? 0) !== run ||
          (live.hymnSeekRun ?? 0) !== seekRun || current?.type !== 'hymn' || current.id !== id ||
          target?.type !== 'hymn' || target.id !== id || !Number.isInteger(target.cueMs)) return;
      live.slideIndex = index;
      broadcastLiveState();
    }

    function renderSelectedVerseActions() {
      document.getElementById('bibleSelectionActions').classList.toggle('hidden', state.selectedVerses.size === 0);
    }

    function selectedBibleVerses() {
      return state.currentBibleResults.filter((_, index) => state.selectedVerses.has(index));
    }

    function queueBiblePassage(slides, count) {
      const label = slides.length === 1 ? slides[0].reference : `${slides[0].reference} y más`;
      const sublabel = count === 1 ? `Biblia ${state.bibleVersion}` : `Biblia ${state.bibleVersion} · ${count} versículos`;
      state.serviceQueue.push({ label, sublabel, slides });
      updateProgram();
      showToast(count === 1 ? 'Versículo añadido al Programa del sábado.' : 'Selección añadida al Programa del sábado.', 'success');
    }

    function bindProjectionPreview(getLoadedMedia) {
      const dialog = document.getElementById('projectionPreview');
      const open = document.getElementById('btnProjectionPreview');
      const stage = document.getElementById('projectionPreviewStage');
      const content = document.getElementById('projectionPreviewContent');
      const previous = document.getElementById('projectionPreviewPrevious');
      const next = document.getElementById('projectionPreviewNext');
      const navigation = document.getElementById('projectionPreviewNav');
      const counter = document.getElementById('projectionPreviewCount');
      let sources;
      let preview;

      function render() {
        renderProjectorStage(preview, state.churchName, stage);
        const count = preview.mode === 'slide' ? preview.slides.length : 0;
        navigation.classList.toggle('hidden', count < 2);
        previous.disabled = preview.slideIndex <= 0;
        next.disabled = preview.slideIndex >= count - 1;
        counter.textContent = `${preview.slideIndex + 1} / ${count}`;
      }

      function selectContent() {
        preview = { ...sources[Number(content.value)] };
        render();
      }

      function move(direction) {
        const index = preview.slideIndex + direction;
        if (preview.mode !== 'slide' || !preview.slides[index]) return;
        preview.slideIndex = index;
        render();
      }

      open.addEventListener('click', () => {
        sources = [{ ...state.live }];
        content.replaceChildren(new Option('Contenido actual', '0'));
        const verses = selectedBibleVerses();
        const loaded = getLoadedMedia();
        if (verses.length) loaded.push({ label: 'Selección de versículos', slides: chunkBiblePassages(verses, state.bibleVersion) });
        const announcements = getAllMediaItems().map(slide => ({ label: slide.title, slides: [slide] }));
        for (const [label, items] of [['Contenido seleccionado', loaded], ['Programa del sábado', state.serviceQueue], ['Anuncios y fotos', announcements]]) {
          if (!items.length) continue;
          const group = document.createElement('optgroup');
          group.label = label;
          for (const item of items) {
            group.append(new Option(item.label, String(sources.length)));
            sources.push({ ...state.live, mode: 'slide', slides: item.slides, slideIndex: 0 });
          }
          content.append(group);
        }
        selectContent();
        dialog.showModal();
      });
      content.addEventListener('change', selectContent);
      previous.addEventListener('click', () => move(-1));
      next.addEventListener('click', () => move(1));
      dialog.addEventListener('keydown', event => {
        const direction = slideKeys.get(event.key);
        if (!direction || event.target.closest('select, video')) return;
        event.preventDefault();
        move(direction);
      });
      document.getElementById('closeProjectionPreview').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        if (dialog.open) return;
        clearPreviewStage(stage);
        preview = sources = null;
        open.focus();
      });
      return dialog;
    }

    function programSchedule(week) {
      if (state.serviceQueue.some(item => item.scheduleDate === week.saturday)) return false;
      state.serviceQueue.push({
        label: ScheduleModel.weekLabel(week.saturday),
        sublabel: 'Itinerario semanal',
        scheduleDate: week.saturday,
        slides: withScheduleCovers(ScheduleModel.makeSlides(week)).slides
      });
      updateProgram();
      return true;
    }

    function refreshProgramWeeks(weeks) {
      const byDate = new Map(weeks.map(week => [week.saturday, week]));
      const items = state.serviceQueue.filter(item => byDate.has(item.scheduleDate));
      if (!items.length) return;
      for (const item of items) {
        item.slides = withScheduleCovers(ScheduleModel.makeSlides(byDate.get(item.scheduleDate))).slides;
      }
      updateProgram();
    }

    function refreshProjectedWeek(slides) {
      const date = slides[0]?.saturday;
      if (!date) return;
      const matches = slide => ['schedule', 'schedule-cover'].includes(slide.type) && slide.saturday === date;
      const start = state.live.slides.findIndex(matches);
      if (start < 0) return;
      let end = start + 1;
      while (end < state.live.slides.length && matches(state.live.slides[end])) end++;
      state.live.slides = [...state.live.slides.slice(0, start), ...slides, ...state.live.slides.slice(end)];
      if (state.live.slideIndex >= end) state.live.slideIndex += slides.length - (end - start);
      else if (state.live.slideIndex >= start) state.live.slideIndex = Math.min(state.live.slideIndex, start + slides.length - 1);
      broadcastLiveState();
    }

    function programCard(kind) {
      return { type: 'program-card', kind };
    }

    function startProgram(index = 0, fromStart = true) {
      const slides = state.serviceQueue.flatMap(item => HymnController.withCurrentTiming(item.slides));
      if (!slides.length) return;
      const welcome = fromStart && state.live.includeProgramWelcome;
      if (welcome) slides.unshift(programCard('welcome'));
      if (state.live.includeProgramClosing !== false) slides.push(programCard('closing'));
      const offset = state.serviceQueue.slice(0, index).reduce((total, item) => total + item.slides.length, 0);
      if (carouselTimer) toggleCarousel();
      projectSlides(slides, offset, { inProgram: true });
    }

    function showProjectionSettings(category) {
      const dialog = document.getElementById('projectionSettings');
      if (category) {
        for (const button of dialog.querySelectorAll('[data-settings-tab]')) button.setAttribute('aria-pressed', String(button.dataset.settingsTab === category));
        for (const panel of dialog.querySelectorAll('[data-settings-panel]')) panel.hidden = panel.dataset.settingsPanel !== category;
      }
      if (!dialog.open) dialog.show();
      document.getElementById('btnProjectionSettings').setAttribute('aria-expanded', 'true');
    }

    function bindOperatorLayout() {
      const dialog = document.getElementById('projectionSettings');
      const open = document.getElementById('btnProjectionSettings');
      const close = document.getElementById('closeProjectionSettings');
      const header = document.getElementById('operatorHeader');
      const operator = document.getElementById('operatorApp');
      new ResizeObserver(() => operator.style.setProperty('--operator-settings-top', `${header.offsetHeight + 12}px`)).observe(header);
      open.addEventListener('click', () => dialog.open ? dialog.close() : showProjectionSettings('appearance'));
      close.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => open.setAttribute('aria-expanded', 'false'));
      for (const button of dialog.querySelectorAll('[data-settings-tab]')) {
        button.addEventListener('click', () => showProjectionSettings(button.dataset.settingsTab));
      }
      for (const id of ['btnProjectionPreview', 'btnFullscreenLocal']) {
        document.getElementById(id).addEventListener('click', () => { if (dialog.open) dialog.close(); });
      }
      const edit = document.getElementById('btnEditProgram');
      edit.addEventListener('click', () => {
        const active = document.getElementById('programPanel').classList.toggle('editing-program');
        edit.setAttribute('aria-pressed', String(active));
        edit.querySelector('span').textContent = active ? 'Terminar edición' : 'Editar';
      });
    }

    function bindProjectionControls() {
      const backgroundSelect = document.getElementById('projectionBackgroundSelect');
      const customOptions = document.getElementById('customBackgroundOptions');
      const chooseBackground = document.getElementById('chooseBackground');
      const backgroundFiles = document.getElementById('backgroundFiles');
      const deleteBackground = document.getElementById('deleteBackground');
      let backgroundBusy = false;
      function renderBackgroundOptions() {
        customOptions.replaceChildren(...state.backgrounds.map(item => new Option(item.title, item.id)));
        customOptions.hidden = !state.backgrounds.length;
        backgroundSelect.value = state.live.background || '';
        deleteBackground.hidden = !state.backgrounds.some(item => item.id === backgroundSelect.value);
        chooseBackground.disabled = deleteBackground.disabled = backgroundBusy;
      }
      renderBackgroundOptions();
      backgroundSelect.addEventListener('change', () => {
        selectBackground(backgroundSelect.value);
        renderBackgroundOptions();
        broadcastLiveState();
      });
      chooseBackground.addEventListener('click', () => backgroundFiles.click());
      backgroundFiles.addEventListener('change', async () => {
        const files = Array.from(backgroundFiles.files);
        backgroundFiles.value = '';
        if (!files.length || backgroundBusy) return;
        backgroundBusy = true;
        renderBackgroundOptions();
        let added = 0;
        for (const file of files) {
          try {
            const background = await addBackground(file);
            if (background) {
              selectBackground(background.id);
              added++;
            }
          } catch (error) {
            console.warn('No se pudo cargar el fondo', file.name, error);
          }
        }
        backgroundBusy = false;
        renderBackgroundOptions();
        broadcastLiveState();
        if (added) showToast(`${added} fondo(s) guardado(s).`, 'success');
        if (added !== files.length) showToast('Algunas imágenes no se pudieron guardar. Usa JPG, PNG o WebP.', 'error');
      });
      deleteBackground.addEventListener('click', async () => {
        const id = backgroundSelect.value;
        if (backgroundBusy || !state.backgrounds.some(item => item.id === id)) return;
        backgroundBusy = true;
        renderBackgroundOptions();
        const removed = await removeBackground(id);
        backgroundBusy = false;
        renderBackgroundOptions();
        if (removed) broadcastLiveState();
        else showToast('No se pudo quitar el fondo.', 'error');
      });

      for (const [id, key] of [['coverThemeSelect', 'coverTheme'], ['welcomeTextSelect', 'welcomeText'], ['closingTextSelect', 'closingText']]) {
        const select = document.getElementById(id);
        if (Array.from(select.options).some(option => option.value === state.live[key])) select.value = state.live[key];
        select.addEventListener('change', () => {
          state.live[key] = select.value;
          broadcastLiveState();
        });
      }
      for (const [id, key, initial] of [['includeProgramWelcome', 'includeProgramWelcome', false], ['includeProgramClosing', 'includeProgramClosing', true]]) {
        const checkbox = document.getElementById(id);
        checkbox.checked = state.live[key] ?? initial;
        checkbox.addEventListener('change', () => {
          state.live[key] = checkbox.checked;
          renderServiceQueue(state.serviceQueue);
          saveLiveState();
        });
      }

      // Selector de Pantalla (Secundaria vs Principal)
      const screenSel = document.getElementById('screenTargetSelect');
      screenSel.value = state.targetScreen || 'secondary';
      screenSel.addEventListener('change', (e) => {
        setTargetScreen(e.target.value);
        if (state.targetScreen === 'primary') closeDesktopProjector();
        updateProjectorConnDot();
      });

      // Controles de Cintilla Horizontal
      if (!state.live.ticker) state.live.ticker = { enabled: false, text: '', speed: '18s', style: 'gold' };
      const tickerInput = document.getElementById('tickerTextInput');
      const tickerSpeed = document.getElementById('tickerSpeedSelect');
      const tickerStyle = document.getElementById('tickerStyleSelect');
      const tickerBtn = document.getElementById('btnToggleTicker');
      const quickTicker = document.getElementById('btnQuickTicker');
      function renderTickerControls() {
        const active = Boolean(state.live.ticker.enabled);
        renderTickerToggle(tickerBtn, active);
        quickTicker.setAttribute('aria-pressed', String(active));
        quickTicker.querySelector('span').textContent = active ? 'Ocultar cintilla' : 'Cintilla';
      }

      tickerInput.value = state.live.ticker.text || '';
      tickerSpeed.value = state.live.ticker.speed || '18s';
      tickerStyle.value = state.live.ticker.style || 'gold';
      renderTickerControls();
      quickTicker.addEventListener('click', () => {
        if (!state.live.ticker.enabled && !tickerInput.value.trim()) {
          showProjectionSettings('ticker');
          tickerInput.focus();
        } else tickerBtn.click();
      });

      tickerBtn.addEventListener('click', () => {
        const txt = tickerInput.value.trim();
        if (!state.live.ticker.enabled && !txt) {
          return showToast('Escribe primero el texto para la cintilla.', 'error');
        }
        state.live.ticker.text = txt;
        state.live.ticker.enabled = !state.live.ticker.enabled;
        renderTickerControls();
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
      state.currentBibleResults = [];
      renderSelectedVerseActions();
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

      if (isProjectorWindow) {
        document.getElementById('operatorApp').classList.add('hidden');
        document.getElementById('projectorScreen').classList.remove('hidden');
        let liveReceived = false;
        desktop.onLiveUpdate(data => {
          liveReceived = true;
          state.live = data.live;
          state.churchName = data.churchName || state.churchName;
          renderProjectorStage(state.live, state.churchName);
        });
        window.addEventListener('projection-media-progress', event => desktop.sendMediaProgress(event.detail));
        desktop.onHymnToggle(ProjectorProjectionView.toggleStageHymn);
        window.addEventListener('projection-media-ended', event => desktop.sendMediaEnded(event.detail));
        desktop.onVideoToggle(ProjectorProjectionView.toggleStageVideo);
        window.addEventListener('hymn-audio-cue', event => desktop.sendHymnCue(event.detail));
        window.addEventListener('keydown', event => {
          if (event.key === 'Escape') desktop.closeProjector();
          const current = state.live.slides[state.live.slideIndex];
          const direction = slideDirection(event, current?.type === 'presentation');
          if (direction && state.live.mode === 'slide') {
            event.preventDefault();
            desktop.moveSlide(direction);
          }
        });
        const stored = await restoreStoredLive(state.live);
        if (!liveReceived) {
          if (stored.slides[stored.slideIndex]?.type === 'hymn') stored.mode = 'standby';
          renderProjectorStage(stored, state.churchName);
        }
        return;
      }

      desktop.onProjectorChanged(connected => {
        outputConnected = connected;
        updateProjectorConnDot();
      });
      desktop.onNotice(text => showToast(text, 'info'));
      const updateButton = document.getElementById('checkForUpdates');
      updateButton.addEventListener('click', desktop.checkForUpdates);
      desktop.onUpdateStatus(status => {
        updateButton.disabled = Boolean(status);
        updateButton.textContent = status || 'Buscar actualizaciones';
      });
      desktop.onArrow(moveProjection);
      desktop.onMediaEnded(finishMedia);
      desktop.onMediaProgress(showMediaProgress);
      window.addEventListener('projection-media-progress', event => showMediaProgress(event.detail));
      window.addEventListener('projection-media-ended', event => finishMedia(event.detail));
      desktop.onHymnCue(applyHymnCue);
      window.addEventListener('hymn-audio-cue', event => applyHymnCue(event.detail));
      document.getElementById('btnCloseDesktopProjector').addEventListener('click', closeDesktopProjector);

      await loadLibrary();
      function checkDraftWeek() {
        const saturday = ScheduleModel.currentSaturday();
        if (saturday === state.draftWeek) return;
        state.draftWeek = saturday;
        state.serviceQueue = [];
        updateProgram();
      }
      setInterval(checkDraftWeek, 60000);
      window.addEventListener('focus', checkDraftWeek);
      if (state.live.slides[state.live.slideIndex]?.type === 'hymn') state.live.mode = 'standby';
      window.addEventListener('pagehide', () => {
        if (!endPhotoSession()) return;
        renderAnnouncements(getAllMediaItems());
        renderServiceQueue(state.serviceQueue);
        broadcastLiveState();
      });
      bindProjectionControls();
      bindOperatorLayout();
      for (const button of document.querySelectorAll('[data-window-action]')) {
        button.addEventListener('click', () => desktop.windowAction(button.dataset.windowAction));
      }
      document.querySelector('.operator-topbar').addEventListener('mousedown', event => {
        if (event.button === 0 && !event.target.closest('button')) desktop.windowAction('drag');
      });
      bindSavedPrograms();

      document.getElementById('churchNameLabel').textContent = state.churchName;
      updateBibleDbStatus(state.bibles);
      renderAnnouncements(getAllMediaItems());
      renderServiceQueue(state.serviceQueue);
      renderLivePreview(state.live, state.churchName);
      ScheduleController.init({
        project(slides) {
          if (carouselTimer) toggleCarousel();
          projectSlides(withScheduleCovers(slides).slides);
        },
        queue: programSchedule,
        refresh(week) {
          refreshProgramWeeks([week]);
          refreshProjectedWeek(withScheduleCovers(ScheduleModel.makeSlides(week)).slides);
        },
        importedWeeks: refreshProgramWeeks
      });

      let localPresentation = null;
      const choosePresentation = document.getElementById('choosePresentation');
      const presentationName = document.getElementById('localPresentationName');
      choosePresentation.addEventListener('click', desktop.pickPresentation);
      desktop.onPresentationBusy(busy => {
        choosePresentation.disabled = busy;
        choosePresentation.textContent = busy ? 'Preparando diapositivas…' : 'Elegir presentación';
      });
      desktop.onPresentation(result => {
        localPresentation = result;
        presentationName.textContent = result.format === 'pptx'
          ? `${result.title} · PowerPoint`
          : `${result.title} · ${result.slides.length} diapositivas`;
        document.getElementById('projectPresentation').disabled = false;
        document.getElementById('queuePresentation').disabled = false;
      });
      document.getElementById('projectPresentation').addEventListener('click', () => {
        if (!localPresentation) return;
        if (carouselTimer) toggleCarousel();
        projectSlides(localPresentation.slides);
      });
      document.getElementById('queuePresentation').addEventListener('click', () => {
        if (!localPresentation) return;
        state.serviceQueue.push({ label: localPresentation.title, sublabel: 'Presentación', slides: localPresentation.slides });
        updateProgram();
        showToast('Presentación añadida a Programa del sábado.', 'success');
      });

      const music = document.getElementById('localMusicPlayer');
      music.addEventListener('pause', () => {
        document.getElementById('mediaProgress').hidden = true;
        document.getElementById('remainingTime').textContent = '';
      });
      const volume = document.getElementById('appVolume');
      const mute = document.getElementById('muteApp');
      function applyVolume() {
        const value = state.live.volume ?? 1;
        music.volume = value;
        volume.value = Math.round(value * 100);
        mute.textContent = value ? 'Silenciar' : 'Activar sonido';
        document.getElementById('volumeValue').textContent = volume.value + '%';
      }
      applyVolume();
      volume.addEventListener('input', () => {
        state.live.volume = Number(volume.value) / 100;
        applyVolume();
        broadcastLiveState();
      });
      mute.addEventListener('click', () => {
        const value = state.live.volume ?? 1;
        if (value) state.live.lastVolume = value;
        state.live.volume = value ? 0 : state.live.lastVolume || 1;
        applyVolume();
        broadcastLiveState();
      });
      document.getElementById('toggleHymnAudio').addEventListener('click', () => {
        if (state.targetScreen === 'primary') ProjectorProjectionView.toggleStageHymn();
        else desktop.toggleHymn();
      });
      MusicController.init(showToast, () => {
        if (carouselTimer) toggleCarousel();
        setProjectionMode('clear');
      });
      HymnController.init(desktop, {
        project(slides) {
          if (carouselTimer) toggleCarousel();
          projectSlides(slides);
        },
        queue(item) {
          state.serviceQueue.push(item);
          updateProgram();
          showToast('Himno añadido al Programa del sábado.', 'success');
        },
        muted: state.live.hymnMuted !== false,
        setMuted(muted) {
          state.live.hymnMuted = muted;
          broadcastLiveState();
        }
      });

      let localVideo = null;
      document.getElementById('chooseLocalVideo').addEventListener('click', desktop.pickVideo);
      desktop.onVideo(video => {
        localVideo = video;
        document.getElementById('localVideoName').textContent = video.title;
        document.getElementById('projectLocalVideo').disabled = false;
        document.getElementById('queueLocalVideo').disabled = false;
      });
      document.getElementById('projectLocalVideo').addEventListener('click', () => {
        if (!localVideo) return;
        if (carouselTimer) toggleCarousel();
        projectSlides([localVideo]);
      });
      document.getElementById('queueLocalVideo').addEventListener('click', () => {
        if (!localVideo) return;
        state.serviceQueue.push({ label: localVideo.title, sublabel: 'Video local', slides: [localVideo] });
        updateProgram();
        showToast('Video añadido a Programa del sábado.', 'success');
      });
      document.getElementById('toggleLocalVideo').addEventListener('click', () => {
        if (state.targetScreen === 'primary') ProjectorProjectionView.toggleStageVideo();
        else desktop.toggleVideo();
      });

      const returnButton = document.getElementById('returnFromPowerPoint');
      desktop.onPowerPointChanged(({ active, returnToWelcome, failed }) => {
        powerPointActive = active;
        if (active) {
          if (carouselTimer) toggleCarousel();
          music.pause();
          setTargetScreen('secondary');
          document.getElementById('screenTargetSelect').value = 'secondary';
        } else if ((returnToWelcome || failed) && currentPowerPoint()) {
          if (!returnToWelcome || !continueAfterExternalSlide()) {
            externalSlideFinished = returnToWelcome;
            state.live.mode = 'standby';
            broadcastLiveState();
            if (returnToWelcome) desktop.openProjector(livePayload());
          }
        }
        updateProjectorConnDot();
        renderLivePreview(state.live, state.churchName);
        updateExternalControls();
      });
      returnButton.addEventListener('click', finishExternalSlide);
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
          document.getElementById('operatorWorkspace').dataset.activeTab = target;
          document.getElementById('operatorWork').scrollTop = 0;
          const settings = document.getElementById('projectionSettings');
          if (settings.open) settings.close();
          if (target === 'announcements') refreshAnnouncementDraft();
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
      const annPreview = document.getElementById('annColorPreview');
      const annSwatch = document.getElementById('annColorSwatch');
      const titleSize = document.getElementById('annTitleSize');
      const bodySize = document.getElementById('annBodySize');
      const overflowNote = document.getElementById('annPreviewOverflow');
      function readAnnouncement() {
        return {
          type: 'text',
          dept: document.getElementById('annDept').value,
          schedule: document.getElementById('annSchedule').value.trim(),
          title: document.getElementById('annTitle').value.trim(),
          body: document.getElementById('annBody').value.trim(),
          theme: document.getElementById('annTheme').value,
          titleFontPercent: Number(titleSize.value),
          bodyFontPercent: Number(bodySize.value)
        };
      }
      function previewAnnouncement() {
        document.getElementById('annTitleSizeValue').textContent = `${titleSize.value}%`;
        document.getElementById('annBodySizeValue').textContent = `${bodySize.value}%`;
        document.getElementById('annPreviewBackgroundNote').classList.toggle('hidden', !state.live.background);
        renderAnnouncementDraft(annPreview, annSwatch, readAnnouncement(), state.churchName, state.live);
        requestAnimationFrame(checkAnnouncementOverflow);
      }
      function checkAnnouncementOverflow() {
        const message = annPreview.querySelector('.projection-text-message');
        overflowNote.classList.toggle('hidden', !message || message.scrollHeight <= message.clientHeight + 1);
      }
      refreshAnnouncementDraft = () => {
        if (!annForm.classList.contains('hidden') && annPreview.clientWidth) previewAnnouncement();
      };
      new ResizeObserver(checkAnnouncementOverflow).observe(annPreview);
      document.getElementById('btnToggleNewTextForm').addEventListener('click', () => {
        if (!annForm.classList.toggle('hidden')) previewAnnouncement();
      });
      document.getElementById('btnCancelAnnForm').addEventListener('click', () => annForm.classList.add('hidden'));
      annForm.addEventListener('input', previewAnnouncement);
      annForm.addEventListener('submit', (e) => {
        e.preventDefault();
        addAnnouncement({ id: 'ann-' + Date.now(), ...readAnnouncement() });
        annForm.reset();
        previewAnnouncement();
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
          if (!state.currentBibleResults[idx]) return;
          const restoreFocus = toggleEl.contains(document.activeElement);
          if (state.selectedVerses.has(idx)) state.selectedVerses.delete(idx);
          else state.selectedVerses.add(idx);
          renderSelectedVerseActions();
          renderBibleResults(state.currentBibleResults, state.selectedVerses, state.bibleVersion);
          if (restoreFocus) document.querySelector(`[data-action="toggle-verse"][data-idx="${idx}"] input`)?.focus();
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
          queueBiblePassage(slides, 1);
        }
      });

      document.getElementById('btnProjectSelectedRange').addEventListener('click', () => {
        const chosen = selectedBibleVerses();
        if (!chosen.length) return;
        if (carouselTimer) toggleCarousel();
        if (chosen.length === 1) {
          projectSlides([makeBibleVerseSlide(chosen[0], state.bibleVersion)], 0, { bibleReading: true });
        } else {
          projectSlides(chunkBiblePassages(chosen, state.bibleVersion));
        }
      });
      document.getElementById('btnQueueSelectedRange').addEventListener('click', () => {
        const chosen = selectedBibleVerses();
        if (chosen.length) queueBiblePassage(chunkBiblePassages(chosen, state.bibleVersion), chosen.length);
      });

      document.getElementById('btnStartProgram').addEventListener('click', () => startProgram());
      bindQueueDrag();
      document.addEventListener('click', event => {
        if (selectedProgramItem && !event.target.closest('#serviceQueueList [data-queue-index], #nextMiniPreview, #programPreviewControls, #projectionPreview')) clearProgramPreview();
      });
      document.getElementById('returnToNextPreview').addEventListener('click', clearProgramPreview);
      for (const [id, direction] of [['programPreviewPrev', -1], ['programPreviewNext', 1]]) {
        document.getElementById(id).addEventListener('click', () => {
          const index = programPreviewIndex + direction;
          if (!selectedProgramItem?.slides[index]) return;
          programPreviewIndex = index;
          renderSecondaryPreview();
        });
      }
      document.getElementById('serviceQueueList').addEventListener('click', event => {
        const button = event.target.closest('button[data-action]');
        if (!button) {
          const row = event.target.closest('[data-queue-index]');
          if (row && !event.target.closest('.queue-drag-handle')) selectProgramPreview(state.serviceQueue[Number(row.dataset.queueIndex)]);
          return;
        }
        const index = Number(button.dataset.idx);
        const item = state.serviceQueue[index];
        if (!item) return;
        const action = button.dataset.action;
        if (action === 'preview-queue') {
          selectProgramPreview(item);
        } else if (action === 'project-queue') {
          startProgram(index, false);
        } else if (action === 'remove-queue') {
          state.serviceQueue.splice(index, 1);
          updateProgram();
          const next = Math.min(index, state.serviceQueue.length - 1);
          const focus = document.querySelector(`#serviceQueueList [data-action="remove-queue"][data-idx="${next}"]`)
            || document.getElementById('btnEditProgram');
          focus.focus();
        } else {
          const next = index + (action === 'move-up' ? -1 : 1);
          if (!state.serviceQueue[next]) return;
          moveQueueItem(index, next);
          const row = document.getElementById('serviceQueueList').children[next];
          (row.querySelector(`[data-action="${action}"]:enabled`) || row.querySelector('[data-action="project-queue"]')).focus();
        }
      });
      document.getElementById('btnClearQueue').addEventListener('click', () => {
        state.serviceQueue = [];
        updateProgram();
        document.getElementById('btnEditProgram').focus();
      });

      // Controles en Vivo y Proyector
      document.getElementById('btnBlackout').addEventListener('click', () => setProjectionMode('blackout'));
      document.getElementById('btnStandby').addEventListener('click', () => setProjectionMode('standby'));
      document.getElementById('btnClosing').addEventListener('click', () => setProjectionMode('closing'));
      document.getElementById('btnClearText').addEventListener('click', () => setProjectionMode('clear'));

      document.getElementById('btnPrevSlide').addEventListener('click', () => moveProjection(-1));
      document.getElementById('btnNextSlide').addEventListener('click', () => moveProjection(1));

      const fontButtons = document.querySelectorAll('.font-size-btn');
      function markFontSize() {
        for (const button of fontButtons) {
          const selected = button.dataset.font === (state.live.fontSize || 'md');
          button.classList.toggle('bg-amber-600', selected);
          button.classList.toggle('text-white', selected);
          button.classList.toggle('font-semibold', selected);
          button.classList.toggle('bg-slate-800', !selected);
          button.classList.toggle('text-slate-300', !selected);
          button.setAttribute('aria-pressed', String(selected));
        }
      }
      markFontSize();
      fontButtons.forEach(b => {
        b.addEventListener('click', () => {
          state.live.fontSize = b.dataset.font;
          markFontSize();
          broadcastLiveState();
        });
      });

      document.getElementById('btnOpenProjectorWindow').addEventListener('click', () => {
        if (!powerPointActive) presentCurrentSlide({ open: true });
      });
      setInterval(updateProjectorConnDot, 2000);


      document.getElementById('btnFullscreenLocal').addEventListener('click', () => {
        if (powerPointActive) closeDesktopProjector();
        enterLocalFullscreen();
      });
      document.getElementById('exitFullscreenBtn').addEventListener('click', exitLocalFullscreen);
      const previewDialog = bindProjectionPreview(() => {
        const media = [
          { label: state.live.welcomeText || 'Bienvenidos', slides: [programCard('welcome')] },
          { label: state.live.closingText || 'Dios los bendiga', slides: [programCard('closing')] }
        ];
        const selectedDate = document.getElementById('scheduleWeekSelect').value;
        const week = ScheduleModel.load()?.weeks.find(item => item.saturday === selectedDate);
        if (week) media.push({ label: `Itinerario · ${ScheduleModel.weekLabel(week.saturday)}`, slides: withScheduleCovers(ScheduleModel.makeSlides(week)).slides });
        if (localPresentation) media.push({ label: localPresentation.title, slides: localPresentation.slides });
        if (localVideo) media.push({ label: localVideo.title, slides: [localVideo] });
        return media;
      });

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
      const shortcuts = {
        F5: 'btnFullscreenLocal', F6: 'btnProjectionPreview', F7: 'btnClosing',
        F8: 'btnOpenProjectorWindow', F9: 'btnBlackout', F10: 'btnStandby', F11: 'btnClearText'
      };
      window.addEventListener('keydown', (e) => {
        if (previewDialog.open || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
        if (e.key === 'Escape' && document.getElementById('projectionSettings').open) {
          e.preventDefault();
          document.getElementById('projectionSettings').close();
          return;
        }
        if (shortcuts[e.key]) {
          e.preventDefault();
          document.getElementById(shortcuts[e.key]).click();
          return;
        }
        const current = state.live.mode === 'slide' && state.live.slides[state.live.slideIndex];
        const presenting = powerPointActive || current?.type === 'presentation';
        const pageKey = e.key === 'PageUp' || e.key === 'PageDown';
        if (!(presenting && pageKey) && document.activeElement?.closest('input, textarea, select, audio, video, [contenteditable="true"]')) return;
        const direction = slideDirection(e, presenting);
        if (direction && (powerPointActive || externalSlideFinished || state.live.mode === 'slide')) { e.preventDefault(); moveProjection(direction); }
        else if (e.key === 'Escape') {
          if (powerPointActive) setProjectionMode('standby');
          else exitLocalFullscreen();
        }
      });

      lucide.createIcons();
    }

    window.addEventListener('DOMContentLoaded', init);
})();
