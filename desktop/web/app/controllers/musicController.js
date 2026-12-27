const MusicController = (() => {
    'use strict';

    async function init(showToast, showBackground) {
      const get = id => document.getElementById(id);
      const editor = get('musicLibrary');
      const tracks = get('musicTracks');
      const lists = get('musicLists');
      const listTracks = get('musicListTracks');
      const available = get('musicToAdd');
      const files = get('musicFiles');
      const folders = get('musicFolders');
      const search = get('musicSearch');
      const player = get('localMusicPlayer');
      let library = await MusicModel.load();
      let importListId = null;
      let playback = null;
      let objectUrl;

      const findTrack = id => library.tracks.find(track => track.id === id);
      const findList = id => library.lists.find(list => list.id === id);
      const selectedList = () => findList(lists.value);
      const button = (id, action) => get(id).addEventListener('click', action);

      function fillSelect(select, items, emptyText, selectedId = select.value) {
        const options = items.map(item => new Option(item.name, item.id));
        if (!options.length) options.push(new Option(emptyText, ''));
        select.replaceChildren(...options);
        select.value = items.some(item => item.id === selectedId) ? selectedId : options[0].value;
        select.disabled = !items.length;
      }

      function renderTrackControls() {
        const track = findTrack(tracks.value);
        get('removeMusicTrack').disabled = get('playMusicTrack').disabled = !track;
        const retention = get('musicTrackRetention');
        retention.disabled = !track;
        retention.value = track?.retained ? 'keep' : 'session';
        const included = library.lists.some(list => list.retained && list.trackIds.includes(track?.id));
        get('musicTrackRetentionNote').classList.toggle('hidden', !included || track.retained);
      }

      function renderListControls() {
        const list = selectedList();
        const index = list?.trackIds.indexOf(listTracks.value) ?? -1;
        get('moveMusicUp').disabled = index <= 0;
        get('moveMusicDown').disabled = index < 0 || index >= list.trackIds.length - 1;
        get('removeMusicFromList').disabled = index < 0;
        get('playMusicList').disabled = !list?.trackIds.length;
      }

      function renderList(selectedTrack) {
        const list = selectedList();
        get('musicListEditor').classList.toggle('hidden', !list);
        if (!list) return;
        get('musicListRetention').value = list.retained ? 'keep' : 'session';
        fillSelect(listTracks, list.trackIds.map(findTrack).filter(Boolean), 'Lista vacía', selectedTrack);
        fillSelect(available, library.tracks.filter(track => !list.trackIds.includes(track.id)), 'No hay pistas disponibles');
        get('addMusicToList').disabled = !available.value;
        renderListControls();
      }

      function renderPlayer() {
        const track = findTrack(playback?.trackId);
        const list = findList(playback?.listId);
        const index = list?.trackIds.indexOf(track?.id) ?? -1;
        get('localMusicName').textContent = track
          ? (list ? `${track.name} · ${list.name}` : track.name)
          : 'Ninguna pista en reproducción.';
        get('musicNow').hidden = !track;
        const next = findTrack(list?.trackIds[index + 1]);
        get('musicNow').textContent = track ? track.name + (next ? ' → ' + next.name : '') : '';
        get('previousMusic').disabled = index <= 0;
        get('nextMusic').disabled = index < 0 || index >= list.trackIds.length - 1;
        get('stopMusic').disabled = !track;
        player.classList.toggle('hidden', !track);
      }

      function render({ trackId, listId, listTrackId } = {}) {
        const groups = [...new Set(library.tracks.map(track => track.folder || 'Pistas sueltas'))].sort((a, b) => a.localeCompare(b, 'es'));
        fillSelect(folders, [{ id: '*', name: 'Todas' }, ...groups.map(name => ({ id: name, name }))], '', folders.value);
        filterTracks(trackId);
        fillSelect(lists, library.lists, 'Todavía no hay listas', listId);
        renderList(listTrackId);
        renderPlayer();
      }

      function filterTracks(trackId) {
        const query = search.value.trim().toLocaleLowerCase('es');
        const filtered = library.tracks.filter(track => (folders.value === '*' || (track.folder || 'Pistas sueltas') === folders.value)
          && track.name.toLocaleLowerCase('es').includes(query));
        fillSelect(tracks, filtered, 'Sin pistas', trackId);
        renderTrackControls();
      }

      function setSource(source) {
        player.pause();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = source && URL.createObjectURL(source);
        if (objectUrl) player.src = objectUrl;
        else player.removeAttribute('src');
        player.load();
      }

      function play(trackId, listId = null) {
        const track = findTrack(trackId);
        if (!track) return;
        if (get('musicAudioOnly').checked) showBackground();
        playback = { trackId, listId };
        setSource(track.file);
        renderPlayer();
        player.play().catch(error => {
          if (error.name !== 'AbortError' && !player.error) showToast('No se pudo iniciar la reproducción.', 'error');
        });
      }

      function step(direction) {
        const list = findList(playback?.listId);
        if (!list) return;
        const index = list.trackIds.indexOf(playback.trackId);
        const next = list.trackIds[index + direction];
        if (next) play(next, list.id);
      }

      async function commit(next, selection) {
        editor.disabled = true;
        const saved = await MusicModel.save(library, next);
        if (saved) {
          library = next;
          const playingList = findList(playback?.listId);
          if (playback && (!findTrack(playback.trackId) || (playback.listId && !playingList?.trackIds.includes(playback.trackId)))) {
            playback = null;
            setSource(null);
          }
        } else {
          showToast('No se pudo guardar el cambio de música en esta computadora.', 'error');
        }
        editor.disabled = false;
        render(selection);
        return saved;
      }

      function updateList(list, changes, selection) {
        return commit({ ...library, lists: library.lists.map(item => item === list ? { ...item, ...changes } : item) }, selection);
      }

      function moveTrack(direction) {
        const list = selectedList();
        const trackIds = [...list.trackIds];
        const index = trackIds.indexOf(listTracks.value);
        const destination = index + direction;
        if (index < 0 || destination < 0 || destination >= trackIds.length) return;
        [trackIds[index], trackIds[destination]] = [trackIds[destination], trackIds[index]];
        updateList(list, { trackIds });
      }

      function switchView(showLists) {
        get('musicTracksPanel').classList.toggle('hidden', showLists);
        get('musicListsPanel').classList.toggle('hidden', !showLists);
        get('showMusicTracks').setAttribute('aria-pressed', !showLists);
        get('showMusicLists').setAttribute('aria-pressed', showLists);
      }

      function chooseFiles(listId = null) {
        importListId = listId;
        files.click();
      }

      button('showMusicTracks', () => switchView(false));
      button('showMusicLists', () => switchView(true));
      button('chooseMusic', () => chooseFiles());
      button('loadMusicIntoList', () => chooseFiles(lists.value));
      const folderFiles = get('musicFolderFiles');
      button('chooseMusicFolder', () => { importListId = null; folderFiles.click(); });
      folders.addEventListener('change', () => filterTracks());
      search.addEventListener('input', () => filterTracks());
      function importTracks(input) {
        const selectedFiles = Array.from(input.files);
        input.value = '';
        const imported = selectedFiles.filter(file => /\.(mp3|wav|m4a|ogg|opus|flac)$/i.test(file.name))
          .map(file => ({ id: crypto.randomUUID(), name: file.name, folder: file.webkitRelativePath.split('/').slice(0, -1).join('/'), retained: false, file }));
        if (input === files && imported.length !== selectedFiles.length) showToast('Elige archivos MP3, WAV, M4A, OGG, OPUS o FLAC.', 'info');
        if (!imported.length) {
          if (input === folderFiles) showToast('Esta carpeta no contiene pistas compatibles.', 'info');
          return;
        }
        search.value = '';
        folders.value = '*';
        const list = findList(importListId);
        const nextLists = list ? library.lists.map(item => item === list
          ? { ...item, trackIds: [...item.trackIds, ...imported.map(track => track.id)] } : item) : library.lists;
        commit({ tracks: [...library.tracks, ...imported], lists: nextLists },
          { trackId: imported[0].id, listTrackId: imported[0].id });
      }
      files.addEventListener('change', () => importTracks(files));
      folderFiles.addEventListener('change', () => importTracks(folderFiles));

      tracks.addEventListener('change', renderTrackControls);
      button('playMusicTrack', () => play(tracks.value));
      tracks.addEventListener('dblclick', () => play(tracks.value));
      for (const field of [tracks, search, lists, listTracks]) {
        field.addEventListener('keydown', event => {
          if (event.key !== 'Enter' || event.repeat || event.isComposing) return;
          event.preventDefault();
          if (field === lists) get('playMusicList').click();
          else if (field === listTracks) play(listTracks.value, lists.value);
          else play(tracks.value);
        });
      }
      get('musicTrackRetention').addEventListener('change', event => {
        const retained = event.target.value === 'keep';
        commit({ ...library, tracks: library.tracks.map(track => track.id === tracks.value ? { ...track, retained } : track) });
      });
      button('removeMusicTrack', () => {
        const id = tracks.value;
        const count = library.lists.filter(list => list.trackIds.includes(id)).length;
        if (count && !window.confirm('¿Quitar esta pista de la biblioteca y de las listas donde aparece?')) return;
        commit({
          tracks: library.tracks.filter(track => track.id !== id),
          lists: library.lists.map(list => ({ ...list, trackIds: list.trackIds.filter(trackId => trackId !== id) }))
        });
      });

      get('createMusicList').addEventListener('submit', async event => {
        event.preventDefault();
        const input = get('musicListName');
        const name = input.value.trim();
        if (!name) return;
        const list = { id: crypto.randomUUID(), name, retained: false, trackIds: [] };
        if (await commit({ ...library, lists: [...library.lists, list] }, { listId: list.id })) input.value = '';
        input.focus();
      });
      lists.addEventListener('change', () => renderList());
      listTracks.addEventListener('change', renderListControls);
      get('musicListRetention').addEventListener('change', event => updateList(selectedList(), { retained: event.target.value === 'keep' }));
      button('deleteMusicList', () => {
        const list = selectedList();
        if (list.retained && !window.confirm(`¿Quitar la lista conservada «${list.name}»?`)) return;
        commit({ ...library, lists: library.lists.filter(item => item !== list) });
      });
      button('addMusicToList', () => {
        const list = selectedList();
        const trackId = available.value;
        if (trackId) updateList(list, { trackIds: [...list.trackIds, trackId] }, { listTrackId: trackId });
      });
      button('playMusicList', () => {
        const list = selectedList();
        play(list.trackIds[0], list.id);
      });
      listTracks.addEventListener('dblclick', () => play(listTracks.value, lists.value));
      button('moveMusicUp', () => moveTrack(-1));
      button('moveMusicDown', () => moveTrack(1));
      button('removeMusicFromList', () => {
        const list = selectedList();
        updateList(list, { trackIds: list.trackIds.filter(id => id !== listTracks.value) });
      });

      button('previousMusic', () => step(-1));
      button('nextMusic', () => step(1));
      button('stopMusic', () => {
        player.pause();
        player.currentTime = 0;
      });
      player.addEventListener('ended', () => step(1));
      player.addEventListener('timeupdate', () => {
        if (!Number.isFinite(player.duration) || !player.duration || !playback) return;
        window.dispatchEvent(new CustomEvent('projection-media-progress', {
          detail: { music: true, elapsed: player.currentTime, duration: player.duration }
        }));
      });
      player.addEventListener('error', () => showToast('No se pudo reproducir esta pista. Prueba con un archivo MP3 o WAV.', 'error'));
      render();
      editor.disabled = false;
    }

    return { init };
})();
