const HymnController = (() => {
    'use strict';

    function init(desktop, { project, queue, muted, setMuted }) {
      const get = id => document.getElementById(id);
      const pick = get('pickHymnLibrary');
      const status = get('hymnLibraryStatus');
      const fields = get('hymnSelectionFields');
      const search = get('hymnSearch');
      const list = get('hymnList');
      const mode = get('hymnMode');
      const mute = get('hymnMuted');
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
        projectButton.disabled = queueButton.disabled = !hymn;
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
        if (hymn) desktop.selectHymn(hymn.number, mode.value, addToProgram);
      }

      pick.addEventListener('click', desktop.pickHymnLibrary);
      get('pickHymnTimes').addEventListener('click', desktop.pickHymnTimes);
      desktop.onHymnBusy(busy => {
        pick.disabled = busy;
        fields.disabled = busy || !hymns.length;
        status.textContent = busy ? 'Leyendo la biblioteca…' : folder || 'Elige la carpeta que contiene Letra y Musica.';
      });
      desktop.onHymnLibrary(data => {
        hymns = data.hymns.map(hymn => ({ ...hymn, searchTitle: normalize(hymn.title) }));
        folder = `${hymns.length} himnos · ${data.path}`;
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
      projectButton.addEventListener('click', () => select(false));
      queueButton.addEventListener('click', () => select(true));
      desktop.loadHymnLibrary();
    }

    return { init };
})();
