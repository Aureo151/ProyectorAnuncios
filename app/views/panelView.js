const ProjectorPanelView = (() => {
    'use strict';

    const { THEMES, escapeHtml } = ProjectorProjectionView;

    function showToast(msg, type = 'info') {
      const container = document.getElementById('toastContainer');
      const el = document.createElement('div');
      const colors = type === 'error' ? 'bg-rose-900/95 border-rose-500/50 text-rose-100' :
                     type === 'success' ? 'bg-emerald-900/95 border-emerald-500/50 text-emerald-100' :
                     'bg-slate-800/95 border-slate-600 text-slate-100';
      el.className = `px-4 py-2.5 rounded-xl border text-xs font-medium shadow-xl backdrop-blur transition-all ${colors}`;
      el.textContent = msg;
      container.appendChild(el);
      setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3200);
    }

    function renderAnnouncements(items) {
      const grid = document.getElementById('announcementsGrid');
      document.getElementById('annCountLabel').textContent = `(${items.length} elementos)`;

      if (!items.length) {
        grid.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-slate-400">No hay anuncios todavía. Crea uno en texto o sube una fotografía.</div>`;
        return;
      }

      grid.innerHTML = items.map((item) => {
        const isPhoto = item.type === 'photo';
        const preview = isPhoto
          ? `<div class="relative">
               <img src="${item.dataUrl}" alt="${escapeHtml(item.title)}" class="w-full h-28 object-cover rounded-lg border border-slate-700" />
               <span class="absolute bottom-1.5 left-1.5 rounded bg-slate-950/95 px-2 py-1 text-[10px] font-semibold ${item.retained ? 'text-amber-300' : 'text-slate-200'}">${item.retained ? 'Predeterminada' : 'De esta sesión'}</span>
             </div>`
          : `<div class="w-full h-28 rounded-lg ${THEMES[item.theme] || THEMES.navy} p-3 flex flex-col justify-between border border-white/10">
               <span class="text-[10px] font-semibold text-amber-300 uppercase truncate">${escapeHtml(item.dept)}</span>
               <p class="text-xs font-bold text-white line-clamp-2">${escapeHtml(item.title)}</p>
               <span class="text-[10px] text-slate-300 truncate">${escapeHtml(item.schedule || '')}</span>
             </div>`;

        return `
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-2 hover:border-slate-700 transition">
            ${preview}
            <div class="flex flex-wrap items-center gap-1 pt-0.5">
              <button type="button" data-action="project-item" data-id="${item.id}" class="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition flex items-center justify-center gap-1">
                <i data-lucide="cast" class="w-3 h-3"></i> Proyectar
              </button>
              <button type="button" data-action="queue-item" data-id="${item.id}" class="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition">
                <i data-lucide="list-plus" class="w-3.5 h-3.5"></i> Añadir al programa
              </button>
              ${isPhoto ? `<button type="button" data-action="retain-photo" data-id="${item.id}" class="px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold disabled:opacity-50">
                ${item.retained ? 'Dejar temporal' : 'Conservar'}
              </button>` : ''}
              <button type="button" data-action="delete-item" data-id="${item.id}" title="Eliminar" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 text-[11px] transition">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>`;
      }).join('');
      lucide.createIcons();
    }

    function renderBibleResults(results, selectedVerses, version) {
      const listEl = document.getElementById('bibleResultsList');
      if (!results.length) {
        listEl.innerHTML = `
          <div class="text-center py-6 px-4 bg-slate-950/50 rounded-xl border border-slate-800 space-y-2">
            <p class="text-xs text-slate-300">No se encontró ese pasaje en la base actual.</p>
            <p class="text-[11px] text-slate-400">Si estás sin internet o usando NVI, usa <strong>Descargar RV1960 Offline</strong> o <strong>Importar JSON</strong> arriba para tener los 66 libros completos.</p>
          </div>`;
        return;
      }

      listEl.innerHTML = results.map((v, idx) => {
        const isSelected = selectedVerses.has(idx);
        return `
          <div class="p-3 rounded-xl border transition flex items-start justify-between gap-3 ${isSelected ? 'bg-amber-500/10 border-amber-500/50' : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'}">
            <div class="flex items-start gap-2.5 flex-1 cursor-pointer" data-action="toggle-verse" data-idx="${idx}">
              <input type="checkbox" ${isSelected ? 'checked' : ''} class="mt-1 accent-amber-500 pointer-events-none" />
              <div>
                <p class="text-xs font-bold text-amber-300">${escapeHtml(v.bookName)} ${v.chapter}:${v.verse} <span class="text-[10px] font-normal text-slate-400">(${version})</span></p>
                <p class="text-xs sm:text-sm text-slate-200 leading-relaxed mt-0.5">${escapeHtml(v.text)}</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1">
              <button type="button" data-action="project-verse" data-idx="${idx}" class="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition flex items-center gap-1">
                <i data-lucide="cast" class="w-3 h-3"></i> Proyectar
              </button>
              <button type="button" data-action="queue-verse" data-idx="${idx}" class="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition">
                <i data-lucide="list-plus" class="w-3.5 h-3.5"></i> Añadir al programa
              </button>
            </div>
          </div>`;
      }).join('');
      lucide.createIcons();
    }

    function updateBibleDbStatus(bibles) {
      const loaded = Object.keys(bibles).filter(k => bibles[k]);
      const dot = document.getElementById('bibleDbStatusDot');
      const txt = document.getElementById('bibleDbStatusText');
      if (loaded.length) {
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
        txt.textContent = `Biblias completas offline listas: ${loaded.join(', ')}`;
      } else {
        dot.className = 'w-2 h-2 rounded-full bg-amber-400';
        txt.textContent = 'Base inicial offline lista (citas frecuentes + consulta en línea RV1960).';
      }
    }

    function renderServiceQueue(queue) {
      document.getElementById('queueCountBadge').textContent = queue.length;
      document.getElementById('btnStartProgram').disabled = !queue.length;
      document.getElementById('btnClearQueue').hidden = !queue.length;
      const list = document.getElementById('serviceQueueList');
      if (!queue.length) {
        list.innerHTML = '<li class="rounded-xl border border-dashed border-slate-700 px-4 py-7 text-center text-sm text-slate-400">Todavía no hay contenido en el programa.</li>';
        return;
      }
      list.innerHTML = queue.map((item, index) => {
        const move = (direction, label, disabled) => `
          <button type="button" data-action="move-${direction}" data-idx="${index}" ${disabled ? 'disabled' : ''}
                  class="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40">
            <i data-lucide="arrow-${direction}" class="h-3.5 w-3.5"></i> ${label}
          </button>`;
        return `
          <li class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <div class="flex min-w-0 items-center gap-3">
              <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-amber-300" aria-hidden="true">${index + 1}</span>
              <div class="min-w-0">
                <p class="break-words text-sm font-semibold text-white">${escapeHtml(item.label)}</p>
                <p class="text-xs text-slate-400">${escapeHtml(item.sublabel || '')}</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              ${move('up', 'Subir', index === 0)}
              ${move('down', 'Bajar', index === queue.length - 1)}
              <button type="button" data-action="project-queue" data-idx="${index}" class="rounded-md border border-amber-500/30 px-2 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-600/20">Empezar aquí</button>
              <button type="button" data-action="remove-queue" data-idx="${index}" class="rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 hover:bg-rose-900/40 hover:text-rose-300">Quitar</button>
            </div>
          </li>`;
      }).join('');
      lucide.createIcons();
    }

    function renderProjectorConnection(connected, hasSecondaryScreen) {
      const dot = document.getElementById('projectorConnDot');
      const badge = document.getElementById('targetScreenBadge');
      if (dot) {
        dot.className = connected ? 'w-2 h-2 rounded-full bg-emerald-300 animate-pulse' : 'w-2 h-2 rounded-full bg-white/40';
      }
      if (badge) {
        if (connected) {
          badge.textContent = 'Pantalla 2 · Conectada';
          badge.className = 'text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
        } else if (hasSecondaryScreen) {
          badge.textContent = 'Pantalla 2 · Secundaria';
          badge.className = 'text-[10px] font-medium px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30';
        } else {
          badge.textContent = 'Pantalla 2 · Secundaria';
          badge.className = 'text-[10px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700';
        }
      }
    }

    function renderTickerToggle(tickerBtn, active) {
      tickerBtn.textContent = active ? 'Ocultar Cintilla' : 'Activar Cintilla';
      tickerBtn.className = active
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white transition'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition';
    }

    function renderBibleSearchPending(title, message) {
      document.getElementById('bibleResultsTitle').textContent = title;
      const pending = document.createElement('div');
      pending.className = 'text-xs text-slate-400 py-4 text-center';
      pending.textContent = message;
      document.getElementById('bibleResultsList').replaceChildren(pending);
    }

    function renderBibleBooks(books) {
      document.getElementById('bibleBookSelect').innerHTML = books.map(book =>
        `<option value="${book.id}">${book.name}</option>`).join('');
    }

    function renderBibleChapters(book) {
      document.getElementById('bibleChapterSelect').innerHTML = Array.from({ length: book.chapters }, (_, i) =>
        `<option value="${i + 1}">Capítulo ${i + 1}</option>`).join('');
    }

    function renderBibleSelection(count) {
      document.getElementById('btnProjectSelectedRange').classList.toggle('hidden', count === 0);
    }

    function renderCarouselToggle(active) {
      const button = document.getElementById('btnToggleCarousel');
      button.innerHTML = active
        ? `<i data-lucide="pause" class="w-3.5 h-3.5"></i><span>Detener Carrusel</span>`
        : `<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Iniciar Carrusel</span>`;
      button.className = active
        ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 transition flex items-center gap-1.5'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1.5';
      lucide.createIcons();
    }

    return {
      showToast, renderAnnouncements, renderBibleResults, renderBibleSearchPending,
      renderBibleBooks, renderBibleChapters, renderBibleSelection, updateBibleDbStatus,
      renderServiceQueue, renderProjectorConnection, renderTickerToggle, renderCarouselToggle
    };
})();
