const ProjectorModel = (() => {
    'use strict';

    function safeStorageGet(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) { return fallback; }
    }
    function safeStorageSet(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
    }

    // ==================== INDEXEDDB PARA FOTOS Y BIBLIAS ====================
    const DB_NAME = 'IASD_Proyector_DB';
    const DB_VERSION = 3;
    let idb = null;

    function openIDB() {
      return new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('bibles')) db.createObjectStore('bibles', { keyPath: 'version' });
            if (!db.objectStoreNames.contains('backgrounds')) db.createObjectStore('backgrounds', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('programs')) db.createObjectStore('programs', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('programPhotos')) db.createObjectStore('programPhotos', { keyPath: 'id' });
          };
          req.onsuccess = (e) => { idb = e.target.result; resolve(idb); };
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    }

    function idbPut(storeName, value) {
      return new Promise((resolve) => {
        if (!idb) return resolve(false);
        try {
          const tx = idb.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put(value);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      });
    }

    function idbGetAll(storeName, fallback = []) {
      return new Promise((resolve) => {
        if (!idb) return resolve(fallback);
        try {
          const tx = idb.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve(fallback);
        } catch (e) { resolve(fallback); }
      });
    }

    function idbDelete(storeName, key) {
      return new Promise((resolve) => {
        if (!idb) return resolve(false);
        try {
          const tx = idb.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).delete(key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) { resolve(false); }
      });
    }

    // ==================== CATÁLOGO DE 66 LIBROS BÍBLICOS ====================
    const BIBLE_BOOKS = [
      { id: 1, name: 'Génesis', abbr: ['gen', 'gn', 'genesis'], chapters: 50 },
      { id: 2, name: 'Éxodo', abbr: ['ex', 'exo', 'exodo'], chapters: 40 },
      { id: 3, name: 'Levítico', abbr: ['lev', 'lv', 'levitico'], chapters: 27 },
      { id: 4, name: 'Números', abbr: ['num', 'nm', 'numeros'], chapters: 36 },
      { id: 5, name: 'Deuteronomio', abbr: ['deut', 'dt', 'deuteronomio'], chapters: 34 },
      { id: 6, name: 'Josué', abbr: ['jos', 'josue'], chapters: 24 },
      { id: 7, name: 'Jueces', abbr: ['jue', 'jueces'], chapters: 21 },
      { id: 8, name: 'Rut', abbr: ['rut', 'rt'], chapters: 4 },
      { id: 9, name: '1 Samuel', abbr: ['1sam', '1s', '1 samuel', '1samuel'], chapters: 31 },
      { id: 10, name: '2 Samuel', abbr: ['2sam', '2s', '2 samuel', '2samuel'], chapters: 24 },
      { id: 11, name: '1 Reyes', abbr: ['1rey', '1r', '1 reyes'], chapters: 22 },
      { id: 12, name: '2 Reyes', abbr: ['2rey', '2r', '2 reyes'], chapters: 25 },
      { id: 13, name: '1 Crónicas', abbr: ['1cro', '1cr', '1 cronicas'], chapters: 29 },
      { id: 14, name: '2 Crónicas', abbr: ['2cro', '2cr', '2 cronicas'], chapters: 36 },
      { id: 15, name: 'Esdras', abbr: ['esd', 'esdras'], chapters: 10 },
      { id: 16, name: 'Nehemías', abbr: ['neh', 'nehemias'], chapters: 13 },
      { id: 17, name: 'Ester', abbr: ['est', 'ester'], chapters: 10 },
      { id: 18, name: 'Job', abbr: ['job'], chapters: 42 },
      { id: 19, name: 'Salmos', abbr: ['sal', 'sl', 'salmo', 'salmos'], chapters: 150 },
      { id: 20, name: 'Proverbios', abbr: ['prov', 'pr', 'proverbios'], chapters: 31 },
      { id: 21, name: 'Eclesiastés', abbr: ['ecl', 'ec', 'eclesiastes'], chapters: 12 },
      { id: 22, name: 'Cantares', abbr: ['cant', 'cnt', 'cantares'], chapters: 8 },
      { id: 23, name: 'Isaías', abbr: ['is', 'isa', 'isaias'], chapters: 66 },
      { id: 24, name: 'Jeremías', abbr: ['jer', 'jr', 'jeremias'], chapters: 52 },
      { id: 25, name: 'Lamentaciones', abbr: ['lam', 'lamentaciones'], chapters: 5 },
      { id: 26, name: 'Ezequiel', abbr: ['ez', 'eze', 'ezequiel'], chapters: 48 },
      { id: 27, name: 'Daniel', abbr: ['dan', 'dn', 'daniel'], chapters: 12 },
      { id: 28, name: 'Oseas', abbr: ['os', 'oseas'], chapters: 14 },
      { id: 29, name: 'Joel', abbr: ['jl', 'joel'], chapters: 3 },
      { id: 30, name: 'Amós', abbr: ['am', 'amos'], chapters: 9 },
      { id: 31, name: 'Abdías', abbr: ['abd', 'abdias'], chapters: 1 },
      { id: 32, name: 'Jonás', abbr: ['jon', 'jonas'], chapters: 4 },
      { id: 33, name: 'Miqueas', abbr: ['miq', 'miqueas'], chapters: 7 },
      { id: 34, name: 'Nahúm', abbr: ['nah', 'nahum'], chapters: 3 },
      { id: 35, name: 'Habacuc', abbr: ['hab', 'habacuc'], chapters: 3 },
      { id: 36, name: 'Sofonías', abbr: ['sof', 'sofonias'], chapters: 3 },
      { id: 37, name: 'Hageo', abbr: ['hag', 'hageo'], chapters: 2 },
      { id: 38, name: 'Zacarías', abbr: ['zac', 'zacarias'], chapters: 14 },
      { id: 39, name: 'Malaquías', abbr: ['mal', 'malaquias'], chapters: 4 },
      { id: 40, name: 'Mateo', abbr: ['mat', 'mt', 'mateo'], chapters: 28 },
      { id: 41, name: 'Marcos', abbr: ['mar', 'mc', 'mr', 'marcos'], chapters: 16 },
      { id: 42, name: 'Lucas', abbr: ['luc', 'lc', 'lucas'], chapters: 24 },
      { id: 43, name: 'Juan', abbr: ['jn', 'jua', 'juan'], chapters: 21 },
      { id: 44, name: 'Hechos', abbr: ['hch', 'hec', 'hechos'], chapters: 28 },
      { id: 45, name: 'Romanos', abbr: ['rom', 'rm', 'romanos'], chapters: 16 },
      { id: 46, name: '1 Corintios', abbr: ['1cor', '1co', '1 corintios'], chapters: 16 },
      { id: 47, name: '2 Corintios', abbr: ['2cor', '2co', '2 corintios'], chapters: 13 },
      { id: 48, name: 'Gálatas', abbr: ['gal', 'gl', 'galatas'], chapters: 6 },
      { id: 49, name: 'Efesios', abbr: ['ef', 'efe', 'efesios'], chapters: 6 },
      { id: 50, name: 'Filipenses', abbr: ['fil', 'flp', 'filipenses'], chapters: 4 },
      { id: 51, name: 'Colosenses', abbr: ['col', 'colosenses'], chapters: 4 },
      { id: 52, name: '1 Tesalonicenses', abbr: ['1tes', '1ts', '1 tesalonicenses'], chapters: 5 },
      { id: 53, name: '2 Tesalonicenses', abbr: ['2tes', '2ts', '2 tesalonicenses'], chapters: 3 },
      { id: 54, name: '1 Timoteo', abbr: ['1tim', '1ti', '1 timoteo'], chapters: 6 },
      { id: 55, name: '2 Timoteo', abbr: ['2tim', '2ti', '2 timoteo'], chapters: 4 },
      { id: 56, name: 'Tito', abbr: ['tit', 'tito'], chapters: 3 },
      { id: 57, name: 'Filemón', abbr: ['flm', 'filemon'], chapters: 1 },
      { id: 58, name: 'Hebreos', abbr: ['heb', 'hebreos'], chapters: 13 },
      { id: 59, name: 'Santiago', abbr: ['stg', 'st', 'santiago'], chapters: 5 },
      { id: 60, name: '1 Pedro', abbr: ['1ped', '1p', '1pe', '1 pedro'], chapters: 5 },
      { id: 61, name: '2 Pedro', abbr: ['2ped', '2p', '2pe', '2 pedro'], chapters: 3 },
      { id: 62, name: '1 Juan', abbr: ['1jn', '1 juan'], chapters: 5 },
      { id: 63, name: '2 Juan', abbr: ['2jn', '2 juan'], chapters: 1 },
      { id: 64, name: '3 Juan', abbr: ['3jn', '3 juan'], chapters: 1 },
      { id: 65, name: 'Judas', abbr: ['jud', 'judas'], chapters: 1 },
      { id: 66, name: 'Apocalipsis', abbr: ['ap', 'apoc', 'apo', 'apocalipsis'], chapters: 22 }
    ];

    // Versículos iniciales integrados (RV1960 y NVI) para respuesta instantánea offline
    const STARTER_VERSES = [
      { book: 43, chapter: 3, verse: 16, RV1960: 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.', NVI: 'Porque tanto amó Dios al mundo que dio a su Hijo unigénito, para que todo el que cree en él no se pierda, sino que tenga vida eterna.' },
      { book: 19, chapter: 23, verse: 1, RV1960: 'Jehová es mi pastor; nada me faltará.', NVI: 'El Señor es mi pastor, nada me falta;' },
      { book: 19, chapter: 23, verse: 2, RV1960: 'En lugares de delicados pastos me hará descansar; junto a aguas de reposo me pastoreará.', NVI: 'en verdes pastos me hace descansar. Junto a tranquilas aguas me conduce;' },
      { book: 19, chapter: 23, verse: 3, RV1960: 'Confortará mi alma; me guiará por sendas de justicia por amor de su nombre.', NVI: 'me infunde nuevas fuerzas. Me guía por sendas de justicia por amor a su nombre.' },
      { book: 50, chapter: 4, verse: 13, RV1960: 'Todo lo puedo en Cristo que me fortalece.', NVI: 'Todo lo puedo en Cristo que me fortalece.' },
      { book: 24, chapter: 29, verse: 11, RV1960: 'Porque yo sé los pensamientos que tengo acerca de vosotros, dice Jehová, pensamientos de paz, y no de mal, para daros el fin que esperáis.', NVI: 'Porque yo sé muy bien los planes que tengo para ustedes —afirma el Señor—, planes de bienestar y no de calamidad, a fin de darles un futuro y una esperanza.' },
      { book: 23, chapter: 41, verse: 10, RV1960: 'No temas, porque yo estoy contigo; no desmayes, porque yo soy tu Dios que te esfuerzo; siempre te ayudaré, siempre te sustentaré con la diestra de mi justicia.', NVI: 'Así que no temas, porque yo estoy contigo; no te angusties, porque yo soy tu Dios. Te fortaleceré y te ayudaré; te sostendré con mi diestra victoriosa.' },
      { book: 45, chapter: 8, verse: 28, RV1960: 'Y sabemos que a los que aman a Dios, todas las cosas les ayudan a bien, esto es, a los que conforme a su propósito son llamados.', NVI: 'Ahora bien, sabemos que Dios dispone todas las cosas para el bien de quienes lo aman, los que han sido llamados de acuerdo con su propósito.' },
      { book: 20, chapter: 3, verse: 5, RV1960: 'Fíate de Jehová de todo tu corazón, y no te apoyes en tu propia prudencia.', NVI: 'Confía en el Señor de todo corazón, y no en tu propia inteligencia.' },
      { book: 20, chapter: 3, verse: 6, RV1960: 'Reconócelo en todos tus caminos, y él enderezará tus veredas.', NVI: 'Reconócelo en todos tus caminos, y él allanará tus sendas.' },
      { book: 40, chapter: 28, verse: 19, RV1960: 'Por tanto, id, y haced discípulos a todas las naciones, bautizándolos en el nombre del Padre, y del Hijo, y del Espíritu Santo;', NVI: 'Por tanto, vayan y hagan discípulos de todas las naciones, bautizándolos en el nombre del Padre y del Hijo y del Espíritu Santo,' },
      { book: 40, chapter: 28, verse: 20, RV1960: 'enseñándoles que guarden todas las cosas que os he mandado; y he aquí yo estoy con vosotros todos los días, hasta el fin del mundo. Amén.', NVI: 'enseñándoles a obedecer todo lo que les he mandado a ustedes. Y les aseguro que estaré con ustedes siempre, hasta el fin del mundo.' },
      { book: 66, chapter: 14, verse: 6, RV1960: 'Vi volar por en medio del cielo a otro ángel, que tenía el evangelio eterno para predicarlo a los moradores de la tierra, a toda nación, tribu, lengua y pueblo,', NVI: 'Luego vi a otro ángel que volaba en medio del cielo y que llevaba el evangelio eterno para anunciarlo a los que viven en la tierra, a toda nación, raza, lengua y pueblo.' },
      { book: 66, chapter: 14, verse: 7, RV1960: 'diciendo a gran voz: Temed a Dios, y dadle gloria, porque la hora de su juicio ha llegado; y adorad a aquel que hizo el cielo y la tierra, el mar y las fuentes de las aguas.', NVI: 'Gritaba a gran voz: «Teman a Dios y denle gloria, porque ha llegado la hora de su juicio. Adoren al que hizo el cielo, la tierra, el mar y los manantiales».' },
      { book: 2, chapter: 20, verse: 8, RV1960: 'Acuérdate del día de reposo para santificarlo.', NVI: 'Acuérdate del sábado, para consagrarlo.' }
    ];

    // ==================== ESTADO DE LA APLICACIÓN ====================
    const DEFAULT_ANNOUNCEMENTS = [
      {
        id: 'ann-1',
        type: 'text',
        dept: 'Bienvenida',
        schedule: 'Todos los Sábados · 9:00 AM',
        title: '¡Bienvenidos a la Casa del Señor!',
        body: 'Nos alegra adorar juntos en este día de reposo. Que la paz de Cristo llene tu corazón.',
        theme: 'navy'
      },
      {
        id: 'ann-2',
        type: 'text',
        dept: 'Sociedad de Jóvenes',
        schedule: 'Sábado · 4:30 PM',
        title: 'Culto Joven: "Fieles hasta el Fin"',
        body: 'Tendremos alabanzas especiales, dinámica bíblica y reflexión de la Palabra. ¡Invita a un amigo!',
        theme: 'gold'
      },
      {
        id: 'ann-3',
        type: 'text',
        dept: 'Escuela Sabática',
        schedule: 'Miércoles · 7:00 PM',
        title: 'Culto de Oración y Testimonios',
        body: 'Un tiempo especial para interceder por las familias de nuestra iglesia y estudiar juntos.',
        theme: 'forest'
      }
    ];

    const draft = safeStorageGet('iasd_service_queue', []);
    const draftWeek = ScheduleModel.currentSaturday();
    const expiredDraft = !Array.isArray(draft) && draft?.saturday !== draftWeek;

    const state = {
      churchName: safeStorageGet('iasd_church_name', 'Iglesia Adventista del Séptimo Día'),
      announcements: safeStorageGet('iasd_announcements', DEFAULT_ANNOUNCEMENTS),
      photos: [],
      backgrounds: [],
      serviceQueue: Array.isArray(draft) ? draft : expiredDraft ? [] : draft.items || [],
      draftWeek,
      savedPrograms: [],
      bibles: { RV1960: null, NVI: null }, // biblias completas si se descargaron/importaron
      bibleVersion: 'RV1960',
      currentBibleResults: [],
      selectedVerses: new Set(),
      targetScreen: safeStorageGet('iasd_target_screen', 'secondary'),
      live: safeStorageGet('iasd_live_state', {
        mode: 'standby', // 'standby' | 'blackout' | 'clear' | 'slide'
        slides: [],
        slideIndex: 0,
        fontSize: 'md',
        ticker: { enabled: false, text: '', speed: '18s', style: 'gold' }
      })
    };

    if (state.live.inProgram && (expiredDraft || (state.live.programWeek && state.live.programWeek !== draftWeek))) {
      state.live = { ...state.live, mode: 'standby', slides: [], slideIndex: 0, inProgram: false };
    }

    function getAllMediaItems() {
      return [...state.announcements, ...state.photos];
    }

    let photoSession = 0;

    async function addPhotoFiles(files) {
      const session = photoSession;
      let added = 0;
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await new Promise((res) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result);
          reader.onerror = reader.onabort = () => res(null);
          reader.readAsDataURL(file);
        });
        if (session !== photoSession) return 0;
        if (!dataUrl) continue;
        const photoItem = {
          id: 'photo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          type: 'photo',
          retained: false,
          title: file.name.replace(/\.[^.]+$/, ''),
          dataUrl
        };
        state.photos.unshift(photoItem);
        added++;
      }
      return added;
    }

    // ==================== MÓDULO BÍBLICO (RV1960 & NVI) ====================
    function normalizeText(str) {
      return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    }

    function parseBibleReference(query) {
      const clean = normalizeText(query).replace(/[:.,]/g, ' ').replace(/\s+/g, ' ');
      const match = clean.match(/^(\d?\s?[a-z]+)\s+(\d+)(?:\s+(\d+)(?:\s*-\s*(\d+))?)?$/);
      if (!match) return null;
      const bookQuery = match[1].replace(/\s+/g, '');
      const chapter = parseInt(match[2], 10);
      const vStart = match[3] ? parseInt(match[3], 10) : null;
      const vEnd = match[4] ? parseInt(match[4], 10) : vStart;

      const book = BIBLE_BOOKS.find(b => {
        const bNorm = normalizeText(b.name).replace(/\s+/g, '');
        return bNorm.startsWith(bookQuery) || b.abbr.some(a => a.replace(/\s+/g, '') === bookQuery || a.replace(/\s+/g, '').startsWith(bookQuery));
      });
      if (!book || chapter < 1 || chapter > book.chapters) return null;
      return { book, chapter, vStart, vEnd };
    }

    function chunkBiblePassages(verses, version) {
      const slides = [];
      let previous;
      let slide;
      let rangeStart;
      let rangePrefix;

      for (const verse of verses) {
        const number = Number(verse.verse);
        if (!slide || previous.bookName !== verse.bookName || previous.chapter !== verse.chapter
            || slide.text.length + verse.text.length + 1 > 240) {
          rangePrefix = `${verse.bookName} ${verse.chapter}:`;
          rangeStart = number;
          slide = { type: 'bible', version, reference: rangePrefix + number, text: verse.text };
          slides.push(slide);
        } else {
          if (number !== Number(previous.verse) + 1) {
            rangePrefix = slide.reference + ', ';
            rangeStart = number;
          }
          slide.reference = rangePrefix + (rangeStart === number ? number : `${rangeStart}-${number}`);
          slide.text += ' ' + verse.text;
        }
        previous = verse;
      }
      return slides;
    }

    const remoteBibleChapters = new Map();

    async function fetchBollsChapter(bookId, chapter) {
      const key = `${bookId}:${chapter}`;
      if (remoteBibleChapters.has(key)) return remoteBibleChapters.get(key);
      try {
        const resp = await fetch(`https://bolls.life/get-text/RV1960/${bookId}/${chapter}/`, {
          signal: AbortSignal.timeout(8000)
        });
        if (!resp.ok) return null;
        const data = await resp.json();
        if (!Array.isArray(data) || !data.length) return null;
        const verses = data.map(v => ({
          book: bookId,
          chapter,
          verse: v.verse,
          text: v.text.replace(/<[^>]+>/g, '').trim()
        }));
        remoteBibleChapters.set(key, verses);
        return verses;
      } catch (e) {
        return null;
      }
    }

    function makeBibleVerseSlide(verse, version) {
      const slide = chunkBiblePassages([verse], version)[0];
      return { ...slide, bibleVerse: { book: Number(verse.book), chapter: Number(verse.chapter), verse: Number(verse.verse) } };
    }

    async function readBibleChapter(book, chapter, version) {
      const matches = verse => Number(verse.book) === book.id && Number(verse.chapter) === chapter;
      if (state.bibles[version]) {
        return { verses: state.bibles[version].filter(matches), complete: true };
      }
      if (version === 'RV1960') {
        const remote = await fetchBollsChapter(book.id, chapter);
        if (remote?.length) return { verses: remote, complete: true };
      }
      const verses = STARTER_VERSES.filter(matches).map(verse => ({
        ...verse, text: verse[version] || verse.RV1960
      }));
      return { verses, complete: false };
    }

    async function findAdjacentBibleVerse(slide, direction) {
      const location = slide.bibleVerse;
      if (!location) return null;
      const bookIndex = BIBLE_BOOKS.findIndex(book => book.id === location.book);
      if (bookIndex < 0) return null;
      let book = BIBLE_BOOKS[bookIndex];
      let chapter = location.chapter;
      if (direction > 0 || location.verse > 1) {
        const { verses, complete } = await readBibleChapter(book, chapter, slide.version);
        const neighbor = verses.find(verse => Number(verse.verse) === location.verse + direction);
        if (neighbor) return makeBibleVerseSlide({ ...neighbor, bookName: book.name }, slide.version);
        const atEnd = complete && verses.some(verse => Number(verse.verse) === location.verse)
          && !verses.some(verse => Number(verse.verse) > location.verse);
        if (direction < 0 || !atEnd) return null;
      }

      chapter += direction;
      if (chapter < 1 || chapter > book.chapters) {
        book = BIBLE_BOOKS[bookIndex + direction];
        if (!book) return null;
        chapter = direction > 0 ? 1 : book.chapters;
      }
      const { verses, complete } = await readBibleChapter(book, chapter, slide.version);
      const neighbor = direction > 0 ? verses.find(verse => Number(verse.verse) === 1)
        : complete && verses.reduce((last, verse) => !last || Number(verse.verse) > Number(last.verse) ? verse : last, null);
      return neighbor ? makeBibleVerseSlide({ ...neighbor, bookName: book.name }, slide.version) : null;
    }

    async function findBibleVerses(query, version, onRemoteLookup) {
      if (!query.trim()) {
        // Mostrar versículos frecuentes
        const results = STARTER_VERSES.map(v => ({
          book: v.book,
          bookName: BIBLE_BOOKS.find(b => b.id === v.book).name,
          chapter: v.chapter,
          verse: v.verse,
          text: v[version] || v.RV1960
        }));
        return { title: `Citas frecuentes (${version})`, results };
      }

      const ref = parseBibleReference(query);
      if (ref) {
        const title = `${ref.book.name} ${ref.chapter} (${version})`;
        let verses = [];

        // 1. Buscar en Biblia completa local si fue cargada/importada
        if (state.bibles[version]) {
          verses = state.bibles[version].filter(v => v.book === ref.book.id && v.chapter === ref.chapter);
        } else {
          // 2. Buscar en versículos integrados
          verses = STARTER_VERSES
            .filter(v => v.book === ref.book.id && v.chapter === ref.chapter)
            .map(v => ({ book: v.book, chapter: v.chapter, verse: v.verse, text: v[version] || v.RV1960 }));

          // 3. Si es RV1960 y faltan versículos del capítulo, intentar consulta en línea a Bolls.life
          if (version === 'RV1960' && (!verses.length || (ref.vStart && !verses.some(v => v.verse === ref.vStart)))) {
            onRemoteLookup(title, `Consultando ${ref.book.name} ${ref.chapter} (RV1960)...`);
            const remote = await fetchBollsChapter(ref.book.id, ref.chapter);
            if (remote && remote.length) verses = remote;
          }
        }

        if (ref.vStart) {
          verses = verses.filter(v => v.verse >= ref.vStart && v.verse <= (ref.vEnd || ref.vStart));
        }

        const results = verses.map(v => ({
          ...v,
          bookName: ref.book.name
        }));
        return { title, results };
      }

      // Búsqueda por palabras clave
      const normQ = normalizeText(query);
      let matches = [];
      if (state.bibles[version]) {
        matches = state.bibles[version].filter(v => normalizeText(v.text).includes(normQ)).slice(0, 40);
      } else {
        matches = STARTER_VERSES
          .filter(v => normalizeText(v[version] || v.RV1960).includes(normQ))
          .map(v => ({ book: v.book, chapter: v.chapter, verse: v.verse, text: v[version] || v.RV1960 }));
      }
      const results = matches.map(v => ({
        ...v,
        bookName: (BIBLE_BOOKS.find(b => b.id === v.book) || { name: 'Libro' }).name
      }));
      const title = `Resultados para "${query}" (${version})`;
      return { title, results };
    }

    async function fetchRV1960() {
      const resp = await fetch('https://bolls.life/static/translations/RV1960.json');
      if (!resp.ok) throw new Error('Error de red');
      const data = await resp.json();
      return data.map(v => ({
        book: v.book,
        chapter: v.chapter,
        verse: v.verse,
        text: String(v.text || '').replace(/<[^>]+>/g, '').trim()
      }));
    }

    function isSessionMedia(slide) {
      return ['video', 'presentation', 'powerpoint'].includes(slide.type);
    }

    function savedProgramPhotoIds(programs = state.savedPrograms) {
      return new Set(programs.flatMap(program => program.items.flatMap(item => item.slides.filter(slide => slide.type === 'photo').map(slide => slide.id))));
    }

    function persistedSlideReferences() {
      const ids = savedProgramPhotoIds();
      for (const photo of state.photos.filter(photo => photo.retained)) ids.add(photo.id);
      // Stored playlists reference IndexedDB instead of storing a second copy of each image.
      return slide => isSessionMedia(slide) ? null : slide.type !== 'photo' ? slide
        : ids.has(slide.id) ? { type: 'photo', id: slide.id } : null;
    }

    function restorePhotos(photos) {
      const byId = new Map(photos.map(photo => [photo.id, photo]));
      return slide => slide.type === 'photo' ? byId.get(slide.id) : slide;
    }

    async function getProgramPhotos(slides) {
      const ids = [...new Set(slides.filter(slide => slide.type === 'photo').map(slide => slide.id))];
      if (!idb || !ids.length) return [];
      try {
        const store = idb.transaction('programPhotos', 'readonly').objectStore('programPhotos');
        const photos = await Promise.all(ids.map(id => new Promise(resolve => {
          const request = store.get(id);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        })));
        return photos.filter(Boolean);
      } catch { return []; }
    }

    function mapProgram(queue, mapSlide) {
      return queue.map(item => ({ ...item, slides: item.slides.map(mapSlide).filter(Boolean) }))
        .filter(item => item.slides.length);
    }

    function mapLive(live, mapSlide) {
      const mapped = live.slides.map(mapSlide);
      const slides = mapped.filter(Boolean);
      const hasCurrent = Boolean(mapped[live.slideIndex]);
      const mode = !hasCurrent && ['slide', 'clear'].includes(live.mode) ? 'standby' : live.mode;
      const slideIndex = hasCurrent ? mapped.slice(0, live.slideIndex).filter(Boolean).length : 0;
      return { ...live, mode, slides, slideIndex };
    }

    function keepAvailableSlide(slide) {
      return isSessionMedia(slide) || slide.type === 'youtube' ? null : slide;
    }

    function withScheduleCovers(slides, slideIndex = 0) {
      const result = [];
      let nextIndex = slideIndex;
      for (let index = 0; index < slides.length; index++) {
        const slide = slides[index];
        const previous = slides[index - 1];
        if (slide.type === 'schedule' &&
            !(previous && previous.saturday === slide.saturday && ['schedule', 'schedule-cover'].includes(previous.type))) {
          result.push({ type: 'schedule-cover', saturday: slide.saturday, dateLabel: slide.dateLabel,
            title: 'Anuncios Iglesia Zona 6' });
          if (index <= slideIndex) nextIndex++;
        }
        result.push(slide);
      }
      return { slides: result.length === slides.length ? slides : result, slideIndex: nextIndex };
    }

    function reviseScheduleSlides(slides, slideIndex = 0) {
      const revised = ScheduleModel.reviseSavedSlides(slides, slideIndex);
      return withScheduleCovers(revised.slides, revised.slideIndex);
    }

    function reviseScheduleInLive(live) {
      if (live.slides.some(slide => !keepAvailableSlide(slide))) {
        live = mapLive(live, keepAvailableSlide);
      }
      return { ...live, ...reviseScheduleSlides(live.slides, live.slideIndex) };
    }

    async function restoreStoredLive(live) {
      if (live.slides.some(slide => slide.type === 'photo') || live.background?.startsWith('custom-')) {
        if (!idb) await openIDB();
        if (live.slides.some(slide => slide.type === 'photo')) live = mapLive(live, restorePhotos([...(await idbGetAll('photos')), ...(await getProgramPhotos(live.slides))]));
        if (live.background?.startsWith('custom-')) restoreBackground(live, await idbGetAll('backgrounds'));
      }
      return reviseScheduleInLive(live);
    }

    async function loadLibrary() {
      await openIDB();
      state.savedPrograms = await idbGetAll('programs');
      const savedPhotos = await idbGetAll('photos', null);
      if (savedPhotos) {
        state.photos = savedPhotos.map(photo => ({ ...photo, retained: true }));
        const storedQueue = state.serviceQueue;
        const storedLive = state.live;
        const programPhotos = await getProgramPhotos([...storedQueue.flatMap(item => item.slides), ...storedLive.slides]);
        const restore = restorePhotos([...state.photos, ...programPhotos]);
        state.serviceQueue = mapProgram(storedQueue, restore);
        state.live = mapLive(storedLive, restore);

        const inlinePhoto = slide => slide.type === 'photo' && slide.dataUrl;
        if (storedQueue.some(item => item.slides.some(slide => inlinePhoto(slide) || isSessionMedia(slide)))) saveServiceQueue();
        if (storedLive.slides.some(slide => inlinePhoto(slide) || isSessionMedia(slide))) saveLiveState();
      }
      let changedQueue = false;
      state.serviceQueue = mapProgram(state.serviceQueue, keepAvailableSlide).map(item => {
        const revised = reviseScheduleSlides(item.slides).slides;
        if (revised === item.slides) return item;
        changedQueue = true;
        return { ...item, slides: revised };
      });
      if (savedPhotos && (changedQueue || expiredDraft || Array.isArray(draft))) saveServiceQueue();
      const revisedLive = reviseScheduleInLive(state.live);
      if (revisedLive.slides !== state.live.slides) {
        state.live = revisedLive;
        if (savedPhotos) saveLiveState();
      }
      const savedBibles = await idbGetAll('bibles');
      for (const { version, verses } of savedBibles) {
        if (version && Array.isArray(verses)) state.bibles[version] = verses;
      }
      state.backgrounds = await idbGetAll('backgrounds');
      restoreBackground(state.live, state.backgrounds);
    }

    function savableProgramItems() {
      return mapProgram(state.serviceQueue, slide => isSessionMedia(slide) ? null : slide.type === 'photo' ? { type: 'photo', id: slide.id } : slide);
    }

    function updateSavedPrograms(programs, program, photos = []) {
      return new Promise(resolve => {
        if (!idb) return resolve(false);
        try {
          const tx = idb.transaction(['programs', 'programPhotos'], 'readwrite');
          const entries = tx.objectStore('programs');
          const images = tx.objectStore('programPhotos');
          if (programs.includes(program)) entries.put(program);
          else entries.delete(program.id);
          for (const photo of photos) images.put(photo);
          const remaining = savedProgramPhotoIds(programs);
          for (const id of savedProgramPhotoIds()) if (!remaining.has(id)) images.delete(id);
          tx.oncomplete = () => {
            state.savedPrograms = programs;
            saveServiceQueue();
            saveLiveState();
            resolve(true);
          };
          tx.onabort = tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    }

    async function saveNamedProgram(name, existing) {
      const items = savableProgramItems();
      if (!items.length) return false;
      const program = { id: existing?.id || crypto.randomUUID(), name, items: structuredClone(items),
        welcome: Boolean(state.live.includeProgramWelcome), closing: state.live.includeProgramClosing !== false };
      const photos = [...new Map(state.serviceQueue.flatMap(item => item.slides).filter(slide => slide.type === 'photo' && slide.dataUrl).map(photo => [photo.id, photo])).values()];
      const programs = [...state.savedPrograms.filter(item => item.id !== program.id), program];
      return await updateSavedPrograms(programs, program, photos) ? program : null;
    }

    async function loadNamedProgram(program) {
      const photos = await getProgramPhotos(program.items.flatMap(item => item.slides));
      const items = mapProgram(structuredClone(program.items), restorePhotos([...state.photos, ...photos]));
      return mapProgram(items, keepAvailableSlide).map(item => ({ ...item, slides: reviseScheduleSlides(item.slides).slides }));
    }

    function deleteNamedProgram(program) {
      return updateSavedPrograms(state.savedPrograms.filter(item => item.id !== program.id), program);
    }

    function restoreBackground(live, backgrounds) {
      const selected = backgrounds.find(item => item.id === live.background);
      live.backgroundData = selected?.dataUrl || '';
      if (!selected && live.background?.startsWith('custom-')) live.background = '';
    }

    function selectBackground(id) {
      state.live.background = id;
      restoreBackground(state.live, state.backgrounds);
    }

    async function addBackground(file) {
      const image = await createImageBitmap(file);
      let dataUrl;
      try {
        const scale = Math.min(1, 1920 / image.width, 1080 / image.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        context.fillStyle = '#000';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      } finally {
        image.close();
      }
      const background = { id: `custom-${crypto.randomUUID()}`, title: file.name.replace(/\.[^.]+$/, ''), dataUrl };
      if (!await idbPut('backgrounds', background)) return null;
      state.backgrounds.push(background);
      return background;
    }

    async function removeBackground(id) {
      if (!await idbDelete('backgrounds', id)) return false;
      state.backgrounds = state.backgrounds.filter(item => item.id !== id);
      if (state.live.background === id) selectBackground('');
      return true;
    }

    async function setPhotoRetention(photo, retained) {
      const saved = retained ? await idbPut('photos', { ...photo, retained })
        : await idbDelete('photos', photo.id);
      if (!saved) return false;
      photo.retained = retained;
      saveServiceQueue();
      saveLiveState();
      return true;
    }

    function removePhotos(shouldRemove) {
      const keep = slide => slide.type === 'photo' && shouldRemove(slide) ? null : slide;
      state.photos = state.photos.filter(photo => !shouldRemove(photo));
      state.serviceQueue = mapProgram(state.serviceQueue, keep);
      state.live = mapLive(state.live, keep);
    }

    function endPhotoSession() {
      photoSession++;
      const temporary = new Set(state.photos.filter(photo => !photo.retained).map(photo => photo.id));
      if (!temporary.size) return false;
      const saved = savedProgramPhotoIds();
      removePhotos(photo => temporary.has(photo.id) && !saved.has(photo.id));
      state.photos = state.photos.filter(photo => !temporary.has(photo.id));
      return true;
    }

    function addAnnouncement(announcement) {
      state.announcements.unshift(announcement);
      safeStorageSet('iasd_announcements', state.announcements);
    }

    async function removeMediaItem(item) {
      if (item.type === 'photo') {
        if (item.retained && !(await idbDelete('photos', item.id))) return false;
        removePhotos(photo => photo.id === item.id);
        saveServiceQueue();
        saveLiveState();
      } else {
        state.announcements = state.announcements.filter(announcement => announcement.id !== item.id);
        safeStorageSet('iasd_announcements', state.announcements);
      }
      return true;
    }

    function saveServiceQueue() {
      safeStorageSet('iasd_service_queue', { saturday: state.draftWeek, items: mapProgram(state.serviceQueue, persistedSlideReferences()) });
    }

    async function saveBible(version, verses) {
      state.bibles[version] = verses;
      await idbPut('bibles', { version, verses });
    }

    function saveLiveState() {
      const stored = mapLive(state.live, persistedSlideReferences());
      delete stored.backgroundData;
      safeStorageSet('iasd_live_state', stored);
    }

    function setTargetScreen(screen) {
      state.targetScreen = screen;
      safeStorageSet('iasd_target_screen', screen);
    }

    function setChurchName(name) {
      state.churchName = name;
      safeStorageSet('iasd_church_name', name);
    }

    return {
      state, BIBLE_BOOKS, loadLibrary, getAllMediaItems, addPhotoFiles, addAnnouncement,
      removeMediaItem, saveServiceQueue, findBibleVerses, chunkBiblePassages, makeBibleVerseSlide, findAdjacentBibleVerse, fetchRV1960,
      saveBible, saveLiveState, restoreStoredLive, setPhotoRetention, endPhotoSession, setTargetScreen, setChurchName,
      withScheduleCovers, selectBackground, addBackground, removeBackground,
      savableProgramItems, saveNamedProgram, loadNamedProgram, deleteNamedProgram
    };
})();
