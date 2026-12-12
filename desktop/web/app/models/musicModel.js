const MusicModel = (() => {
    'use strict';

    let database;
    const emptyLibrary = () => ({ tracks: [], lists: [] });

    async function load() {
      try {
        database = await new Promise((resolve, reject) => {
          const request = indexedDB.open('IASD_Proyector_Musica', 1);
          request.onupgradeneeded = () => request.result.createObjectStore('music');
          request.onsuccess = () => resolve(request.result);
          request.onerror = request.onblocked = reject;
        });
        return await new Promise((resolve, reject) => {
          const request = database.transaction('music').objectStore('music').get('library');
          request.onsuccess = () => resolve(request.result || emptyLibrary());
          request.onerror = reject;
        });
      } catch {
        database?.close();
        database = null;
        return emptyLibrary();
      }
    }

    function retainedLibrary(library) {
      const lists = library.lists.filter(list => list.retained);
      const playlistTracks = new Set(lists.flatMap(list => list.trackIds));
      const tracks = library.tracks.filter(track => track.retained || playlistTracks.has(track.id));
      return { tracks, lists };
    }

    async function save(previous, next) {
      const before = JSON.stringify(retainedLibrary(previous));
      const retained = retainedLibrary(next);
      // Audio is immutable and has its own ID. Compare the metadata before rewriting stored blobs.
      if (before === JSON.stringify(retained)) return true;
      if (!database) return false;
      return new Promise(resolve => {
        try {
          const transaction = database.transaction('music', 'readwrite');
          transaction.oncomplete = () => resolve(true);
          transaction.onabort = transaction.onerror = () => resolve(false);
          const store = transaction.objectStore('music');
          const request = store.get('library');
          request.onsuccess = () => {
            if (JSON.stringify(request.result || emptyLibrary()) !== before) {
              transaction.abort();
              return;
            }
            try { store.put(retained, 'library'); }
            catch { transaction.abort(); }
          };
        } catch { resolve(false); }
      });
    }

    return { load, save };
})();
