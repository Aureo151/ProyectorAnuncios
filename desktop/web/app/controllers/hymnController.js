const HymnController = (() => {
    'use strict';

    let timings = new Map();

    function withCurrentTiming(slides) {
      const first = slides[0];
      if (first?.type !== 'hymn' || !first.audioUrl || first.audioOnly) return slides;
      const cues = timings.get(first.url);
      if (!Array.isArray(cues) || cues.length !== slides.length || !slides.every(slide => slide.type === 'hymn' && slide.id === first.id && slide.audioUrl === first.audioUrl)) return slides;
      return slides.map((slide, index) => ({ ...slide, cueMs: cues[index] }));
    }

    function init(desktop, { project, queue, muted, setMuted }) {
      const get = id => document.getElementById(id);
      const pick = get('pickHymnLibrary');
      const status = get('hymnLibraryStatus');
      const timingStatus = get('hymnTimingStatus');
      const refresh = get('refreshHymnTimes');
      const fields = get('hymnSelectionFields');
      const search = get('hymnSearch');
      const list = get('hymnList');
      const mode = get('hymnMode');
      const mute = get('hymnMuted');
      const audioOnly = get('hymnAudioOnly');
      const projectButton = get('projectHymn');
      const queueButton = get('queueHymn');
      let hymns = [];
      let folder = '';
      const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const currentHymn = () => hymns.find(hymn => String(hymn.number) === list.value);

      function updateSelection() {
        const hymn = currentHymn();
        mode.options[1].disabled = !hymn?.instrumental;
        mode.options[2].disabled = !hymn?.sung;
        if (mode.selectedOptions[0]?.disabled) mode.value = 'lyrics';
        audioOnly.disabled = !hymn || mode.value === 'lyrics';
        if (audioOnly.disabled) audioOnly.checked = false;
        projectButton.disabled = queueButton.disabled = !hymn;
        projectButton.textContent = audioOnly.checked ? 'Reproducir' : 'Proyectar';
      }

      function filter() {
        const query = normalize(search.value);
        const selection = list.value;
        const results = hymns.filter(hymn => !query || (/^\d+$/.test(query)
          ? String(hymn.number).startsWith(String(Number(query))) || String(hymn.number).padStart(3, '0').startsWith(query)
          : hymn.searchTitle.includes(query)));
        list.replaceChildren(...results.map(hymn => new Option(
          `${String(hymn.number).padStart(3, '0')} · ${hymn.title}`, hymn.number)));
        if (results.some(hymn => String(hymn.number) === selection)) list.value = selection;
        else if (results.length) list.selectedIndex = 0;
        else list.replaceChildren(new Option('Sin resultados', ''));
        updateSelection();
      }

      function select(addToProgram) {
        const hymn = currentHymn();
        if (hymn) desktop.selectHymn(hymn.number, mode.value, addToProgram, audioOnly.checked);
      }

      pick.addEventListener('click', desktop.pickHymnLibrary);
      refresh.addEventListener('click', desktop.refreshHymnTimes);
      get('pickHymnTimes').addEventListener('click', desktop.pickHymnTimes);
      desktop.onHymnBusy(busy => {
        pick.disabled = busy;
        refresh.disabled = busy || !hymns.length;
        get('pickHymnTimes').disabled = busy;
        fields.disabled = busy || !hymns.length;
        status.textContent = busy ? 'Leyendo la biblioteca y buscando tiempos…' : folder || 'Elige la carpeta que contiene Letra y Musica.';
      });
      desktop.onHymnLibrary(data => {
        hymns = data.hymns.map(hymn => ({ ...hymn, searchTitle: normalize(hymn.title) }));
        timings = new Map(hymns.filter(hymn => Array.isArray(hymn.cueTimes)).map(hymn => [hymn.firstSlideUrl, hymn.cueTimes]));
        folder = `${hymns.length} himnos`;
        status.title = data.path;
        timingStatus.textContent = data.hymnsWithAudio === 0 ? 'La biblioteca no contiene himnos con audio que requieran sincronización.'
          : data.timedHymns ? `Sincronizados ${data.timedHymns} de ${data.hymnsWithAudio} himnos con audio.`
          : 'Avance manual · Sin tiempos';
        pick.textContent = 'Cambiar carpeta';
        filter();
      });
      desktop.onHymnSelected(data => {
        if (data.queue) queue(data.item);
        else project(data.item.slides);
      });
      mute.checked = muted;
      mute.addEventListener('change', () => setMuted(mute.checked));
      search.addEventListener('input', filter);
      list.addEventListener('change', updateSelection);
      mode.addEventListener('change', updateSelection);
      audioOnly.addEventListener('change', () => {
        if (audioOnly.checked && mute.checked) {
          mute.checked = false;
          setMuted(false);
        }
        updateSelection();
      });
      list.addEventListener('dblclick', () => select(false));
      for (const field of [search, list]) {
        field.addEventListener('keydown', event => {
          if (event.key !== 'Enter' || event.repeat || event.isComposing) return;
          event.preventDefault();
          select(false);
        });
      }
      projectButton.addEventListener('click', () => select(false));
      queueButton.addEventListener('click', () => select(true));
      desktop.loadHymnLibrary();
    }

    return { init, withCurrentTiming };
})();
