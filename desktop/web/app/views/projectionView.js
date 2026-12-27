const ProjectorProjectionView = (() => {
    'use strict';

    function escapeHtml(str) {
      return String(str || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    }

    // ==================== RENDERIZADO DE DIAPOSITIVAS (PROYECTOR Y MINI-MONITOR) ====================
    const THEMES = {
      navy: 'bg-gradient-to-br from-[#071930] via-[#0B2545] to-[#134074]',
      gold: 'bg-gradient-to-br from-[#271803] via-[#452806] to-[#784308]',
      forest: 'bg-gradient-to-br from-[#072219] via-[#0D3B2A] to-[#14533C]',
      burgundy: 'bg-gradient-to-br from-[#2A0813] via-[#4A0E22] to-[#6B1531]',
      slate: 'bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800'
    };

    const backgroundIds = new Set([
      'atitlan', 'acatenango', 'semuc-champey',
      'biblia-abierta', 'templo', 'alabanza', 'oracion', 'comunion', 'servicio'
    ]);
    const welcomeLogo = 'assets/pantalla-inicial.jpg';

    function landscapeClass(background) {
      if (background?.startsWith('custom-')) return 'projection-landscape projection-landscape--custom';
      return backgroundIds.has(background) ? `projection-landscape projection-landscape--${background}` : '';
    }

    function applyCustomBackground(stage, live) {
      const image = live.backgroundData;
      const card = stage.querySelector('.projection-landscape--custom');
      if (card && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image || '')) {
        card.style.setProperty('--landscape-photo', `url("${image}")`);
      }
    }

    function churchLogo(image, classes) {
      const crop = image === welcomeLogo ? ' style="clip-path: circle(44%)"' : '';
      return `<img src="${image}" alt="Iglesia Adventista del Séptimo Día" class="${classes}"${crop}>`;
    }

    function landscapeLogo(isMini, inCorner = false, image = 'assets/fondos/logo-adventista-blanco.svg') {
      return churchLogo(image, `projection-landscape-logo ${isMini ? 'projection-landscape-logo--mini' : ''} ${inCorner ? 'projection-landscape-logo--corner' : ''}`);
    }

    function buildTickerHTML(liveObj, isMini = false) {
      const t = liveObj.ticker;
      if (!t || !t.enabled || !t.text || !t.text.trim()) return '';
      const styles = {
        gold: 'bg-amber-600/95 text-white border-t border-amber-300/60',
        navy: 'bg-[#0B2545]/95 text-amber-200 border-t border-blue-400/40',
        alert: 'bg-rose-700/95 text-white border-t border-rose-300/60'
      };
      const cls = styles[t.style] || styles.gold;
      const pad = isMini ? 'py-1 text-[9px]' : 'py-5 md:py-7';
      const tickerFontStyle = isMini ? '' : 'font-size: clamp(2.4rem, 4.2vw, 5.2rem); line-height: 1.15;';
      const dur = t.speed || '18s';
      return `
        <div class="projection-ticker absolute bottom-0 inset-x-0 z-30 overflow-hidden ${cls} ${pad} font-extrabold tracking-wide shadow-2xl">
          <div class="ticker-track drop-shadow-lg" style="--ticker-dur: ${dur}; ${tickerFontStyle}">${escapeHtml(t.text)}</div>
        </div>`;
    }

    function buildScheduleHTML(slide, live, isMini, tickerHTML) {
      const rows = slide.rows.map(({ label, value, optional }) => `
        <div class="schedule-slide-row">
          <dt>${escapeHtml(label)}</dt>
          <dd class="${value ? '' : 'schedule-slide-pending'}">${escapeHtml(value || (optional ? '' : 'Por confirmar'))}</dd>
        </div>`).join('');
      const dense = slide.rows.length > 3 || slide.rows.some(({ value }) => value.length > 65);
      const font = live.fontSize === 'lg' ? 'lg' : live.fontSize === 'sm' ? 'sm' : 'md';
      const landscape = landscapeClass(live.background);
      return `
        <div class="schedule-slide ${landscape || THEMES[live.coverTheme] || THEMES.navy} fade-enter ${isMini ? 'schedule-slide-mini' : ''} ${tickerHTML ? 'schedule-slide-ticker' : ''} ${dense ? 'schedule-slide-dense' : ''} schedule-slide-${font}">
          <div class="schedule-slide-content">
            <div class="projection-landscape-heading">
              <p class="schedule-slide-date">${escapeHtml(slide.dateLabel)}</p>
              ${landscape ? landscapeLogo(isMini) : ''}
            </div>
            <h2>${escapeHtml(slide.title)}</h2>
            <dl>${rows}</dl>
          </div>
          ${tickerHTML}
        </div>`;
    }

    function buildTitleCard(title, subtitle, live, tickerHTML, scheduleCover = false) {
      const landscape = landscapeClass(live.background);
      return `<div class="projection-title-card ${landscape || THEMES[live.coverTheme] || THEMES.navy} ${scheduleCover ? 'projection-title-card--schedule' : ''} ${tickerHTML ? 'projection-title-card--ticker' : ''}">
        <div class="projection-title-content">
          ${churchLogo(welcomeLogo, 'projection-title-logo')}
          <h2>${escapeHtml(title)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${tickerHTML}
      </div>`;
    }

    function buildSlideHTML(liveObj, churchName, isMini = false, isPreview = false) {
      if (liveObj.mode === 'blackout') {
        return `<div class="w-full h-full bg-black"></div>`;
      }
      const tickerHTML = buildTickerHTML(liveObj, isMini);
      const landscape = landscapeClass(liveObj.background);
      const current = liveObj.slides[liveObj.slideIndex];
      const standby = liveObj.mode === 'standby' ||
        (liveObj.mode === 'slide' && current?.type === 'program-card' && current.kind === 'welcome');
      const welcome = liveObj.welcomeText || 'Bienvenidos';
      const closing = liveObj.closingText || 'Dios los bendiga';
      if (liveObj.mode === 'closing' || (liveObj.mode === 'slide' && current?.type === 'program-card' && current.kind === 'closing'))
        return buildTitleCard(closing, churchName, liveObj, tickerHTML);
      if (liveObj.mode === 'slide' && current?.type === 'schedule-cover')
        return buildTitleCard(current.title, current.dateLabel, liveObj, tickerHTML, true);
      if (standby) return buildTitleCard(welcome, churchName, liveObj, tickerHTML);
      if (liveObj.mode === 'clear' || (liveObj.mode === 'slide' && current?.audioOnly)) {
        if (landscape) {
          return `<div class="w-full h-full ${landscape} relative overflow-hidden">${landscapeLogo(isMini, true)}${tickerHTML}</div>`;
        }
        const bg = ['schedule', 'schedule-cover', 'program-card'].includes(current?.type)
          ? (THEMES[liveObj.coverTheme] || THEMES.navy)
          : current?.type === 'text' ? (THEMES[current.theme] || THEMES.navy) : (THEMES[liveObj.coverTheme] || THEMES.navy);
        return `<div class="w-full h-full ${bg} relative overflow-hidden">${current ? tickerHTML : ''}</div>`;
      }
      if (!current) return `<div class="w-full h-full bg-black"></div>`;

      if (current.type === 'schedule') return buildScheduleHTML(current, liveObj, isMini, tickerHTML);

      if (current.type === 'presentation' && current.url?.startsWith('file:///')) {
        return `<div class="relative flex h-full w-full items-center justify-center bg-black">
          <img src="${escapeHtml(current.url)}" alt="${escapeHtml(current.title)}" class="h-full w-full object-contain">
          ${tickerHTML}
        </div>`;
      }

      if (current.type === 'video' || current.type === 'powerpoint') {
        if (isPreview && !isMini && current.type === 'powerpoint') {
          return `<div class="w-full h-full flex flex-col items-center justify-center gap-2 bg-black p-4 text-center text-white">
            <p class="text-2xl font-semibold">${escapeHtml(current.title)}</p>
            <p class="text-sm text-slate-400">La reproducción se inicia al proyectar.</p>
          </div>`;
        }
        return `<div class="w-full h-full flex items-center justify-center bg-black p-4 text-center font-semibold text-white">
          ${escapeHtml(current.title || 'Video')}
        </div>`;
      }

      if (current.type === 'photo') {
        return `
          <div class="projection-photo w-full h-full bg-black flex items-center justify-center relative">
            <img src="${current.dataUrl}" alt="${escapeHtml(current.title)}" class="max-w-full max-h-full object-contain fade-enter" />
            ${tickerHTML}
          </div>`;
      }

      if (current.type === 'bible') {
        const bibleBackground = liveObj.background?.startsWith('custom-') ? landscape : landscapeClass('biblia-abierta');
        const len = (current.text || '').length;
        const scale = liveObj.fontSize === 'sm' ? 0.85 : (liveObj.fontSize === 'lg' ? 1.18 : 1.0);
        const baseVw = len < 100 ? 4.8 : (len < 190 ? 3.9 : 3.2);
        const vwSize = (baseVw * scale).toFixed(2);
        const bibleStyle = isMini ? '' : `font-size: clamp(2.1rem, ${vwSize}vw, 5.8rem); line-height: 1.24;`;
        const miniTxt = { sm: 'text-[10px]', md: 'text-[11px]', lg: 'text-xs' }[liveObj.fontSize || 'md'];
        const hasTicker = !!(liveObj.ticker && liveObj.ticker.enabled && liveObj.ticker.text && liveObj.ticker.text.trim());
        return `
          <div class="w-full h-full ${bibleBackground} flex flex-col justify-between ${isMini ? 'p-4' : (hasTicker ? 'px-8 pt-6 pb-28 md:px-14 md:pt-8 md:pb-36' : 'p-8 md:p-14')} relative overflow-hidden fade-enter">
            <div class="absolute inset-0 opacity-15 bg-[radial-gradient(ellipse_at_top_right,_#F59E0B_0%,_transparent_60%)]"></div>
            <div class="relative z-10 flex items-center justify-between">
              <span class="${isMini ? 'text-[8px] px-1.5 py-0.5' : 'text-lg md:text-2xl px-5 py-1.5'} rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold tracking-wide">
                ${escapeHtml(current.version)}
              </span>
              <div class="flex items-center gap-2">
              ${liveObj.slides.length > 1 ? `<span class="${isMini ? 'text-[8px]' : 'text-lg md:text-2xl font-semibold'} text-slate-300/90">${liveObj.slideIndex + 1} / ${liveObj.slides.length}</span>` : ''}
                ${landscapeLogo(isMini)}
              </div>
            </div>
            <div class="relative z-10 my-auto flex items-center justify-center text-center px-2">
              <p class="font-serif ${isMini ? miniTxt : ''} text-white font-semibold max-w-[94%] drop-shadow-xl" style="${bibleStyle}">
                “${escapeHtml(current.text)}”
              </p>
            </div>
            <div class="relative z-10 text-center">
              <p class="${isMini ? 'text-[10px]' : 'text-3xl md:text-5xl'} font-extrabold text-amber-300 tracking-wide drop-shadow">
                ${escapeHtml(current.reference)}
              </p>
            </div>
            ${tickerHTML}
          </div>`;
      }

      // Anuncio en texto
      const themeClass = landscape || THEMES[current.theme] || THEMES.navy;
      const scaleAnn = liveObj.fontSize === 'sm' ? 0.85 : (liveObj.fontSize === 'lg' ? 1.18 : 1.0);
      const fontScale = percent => Math.min(150, Math.max(70, Number(percent) || 100)) / 100 * scaleAnn;
      return `
        <div class="projection-text-slide ${themeClass} ${tickerHTML ? 'projection-text-slide--ticker' : ''} fade-enter" style="--announcement-title-scale: ${fontScale(current.titleFontPercent)}; --announcement-body-scale: ${fontScale(current.bodyFontPercent)}">
          <div class="projection-text-content">
          <div class="projection-text-header">
            <span class="projection-text-dept rounded-full bg-white/10 border border-white/25 text-amber-300 font-bold uppercase tracking-wider">
              ${escapeHtml(current.dept || 'Anuncio')}
            </span>
            <div class="projection-text-schedule">
              ${current.schedule ? `<span class="text-amber-200 font-bold">${escapeHtml(current.schedule)}</span>` : ''}
              ${landscape ? landscapeLogo(false) : ''}
            </div>
          </div>
          <div class="projection-text-message">
            <h2 class="font-extrabold text-white tracking-tight drop-shadow-xl">${escapeHtml(current.title)}</h2>
            ${current.body ? `<p class="text-slate-100 font-medium drop-shadow">${escapeHtml(current.body)}</p>` : ''}
          </div>
          <div class="projection-text-footer text-white/80 font-semibold tracking-wider uppercase">${escapeHtml(churchName)}</div>
          </div>
          ${tickerHTML}
        </div>`;
    }

    function renderAnnouncementDraft(preview, swatch, draft, churchName, live) {
      const slide = { ...draft, title: draft.title || 'Título del anuncio' };
      const theme = THEMES[slide.theme] || THEMES.navy;
      swatch.className = `h-5 w-5 rounded border border-slate-600 ${theme}`;
      preview.innerHTML = buildSlideHTML({ ...live, mode: 'slide', slides: [slide], slideIndex: 0 }, churchName, false, true);
      applyCustomBackground(preview, live);
    }

    function fitLandscapePhoto(container) {
      const photo = container.querySelector('.projection-photo > img');
      if (!photo) return;
      const fit = () => {
        if (photo.naturalWidth > photo.naturalHeight) {
          photo.parentElement.classList.add('projection-photo--landscape');
        }
      };
      if (photo.complete) fit();
      else photo.addEventListener('load', fit, { once: true });
    }

    const hymnFrames = new WeakMap();

    function preloadHymnImage(frame, url) {
      if (frame.images.has(url)) return frame.images.get(url);
      const image = new Image();
      image.decoding = 'async';
      image.src = url;
      const ready = image.decode().then(() => image, () => null);
      frame.images.set(url, ready);
      return ready;
    }

    function renderHymnFrame(stage, live, isMini = false, reportError = false) {
      const slide = live?.slides[live.slideIndex];
      if (live?.mode !== 'slide' || slide?.type !== 'hymn' || slide.audioOnly || !slide.url?.startsWith('file:///')) {
        hymnFrames.delete(stage);
        return false;
      }

      const key = `${live.playbackRun ?? 0}:${slide.id}`;
      let frame = hymnFrames.get(stage);
      if (!frame || frame.key !== key) {
        const root = document.createElement('div');
        root.className = 'projection-hymn-media w-full h-full bg-black relative';
        frame = { key, root, images: new Map(), desired: null, visible: null, revision: 0, ticker: null };
        hymnFrames.set(stage, frame);
      }

      const ticker = buildTickerHTML(live, isMini);
      if (frame.ticker !== ticker) {
        frame.root.querySelector('.projection-ticker')?.remove();
        if (ticker) frame.root.insertAdjacentHTML('beforeend', ticker);
        frame.ticker = ticker;
      }

      if (frame.desired !== slide.url || (frame.visible && frame.root.parentElement !== stage)) {
        const revision = ++frame.revision;
        frame.desired = slide.url;
        if (frame.visible?.src !== slide.url || frame.root.parentElement !== stage) {
          preloadHymnImage(frame, slide.url).then(image => {
            if (hymnFrames.get(stage) !== frame || frame.revision !== revision) return;
            if (!image) {
              frame.images.delete(slide.url);
              frame.desired = null;
              if (reportError) window.desktopProjection.reportHymnError();
              return;
            }
            image.alt = slide.title || 'Letra del himno';
            if (frame.visible) frame.visible.replaceWith(image);
            else frame.root.prepend(image);
            frame.visible = image;
            if (frame.root.parentElement !== stage) stage.replaceChildren(frame.root);
          });
        }
      }

      // Keep the current frame and nearby pages decoded for both audio cues and manual navigation.
      const nearby = new Set([slide.url, frame.visible?.src]);
      for (const item of live.slides.slice(Math.max(0, live.slideIndex - 1), live.slideIndex + 3)) {
        if (item.type !== 'hymn' || item.id !== slide.id || !item.url?.startsWith('file:///')) continue;
        nearby.add(item.url);
        preloadHymnImage(frame, item.url);
      }
      for (const url of frame.images.keys()) if (!nearby.has(url)) frame.images.delete(url);
      return true;
    }

    function renderLivePreview(live, churchName) {
      const mini = document.getElementById('liveMiniPreview');
      if (!mini) return;
      if (!renderHymnFrame(mini, live, true)) {
        mini.innerHTML = buildSlideHTML(live, churchName, true);
        applyCustomBackground(mini, live);
        fitLandscapePhoto(mini);
      }

      const statusLabel = document.getElementById('liveStatusLabel');
      const labels = { blackout: 'Pantalla Negra', standby: 'Espera / Logo', closing: 'Fin del programa', clear: 'Solo Fondo', slide: 'En Vivo' };
      statusLabel.textContent = labels[live.mode] || 'En Vivo';

      const total = Math.max(1, live.slides.length);
      const curr = live.slides.length ? live.slideIndex + 1 : 1;
      document.getElementById('slideCounterLabel').textContent = `${curr} / ${total}`;
      const isReading = live.bibleReading && live.slides[live.slideIndex]?.bibleVerse;
      const previous = document.getElementById('btnPrevSlide');
      const next = document.getElementById('btnNextSlide');
      previous.disabled = live.mode !== 'slide' || (!isReading && live.slideIndex <= 0);
      const lastHymnPage = live.slides[live.slideIndex]?.type === 'hymn';
      next.disabled = live.mode !== 'slide' || (!isReading && !lastHymnPage && live.slideIndex >= live.slides.length - 1);
      previous.title = isReading ? 'Versículo anterior (←)' : 'Diapositiva anterior (←)';
      next.title = isReading ? 'Versículo siguiente (→)' : 'Diapositiva siguiente (→)';
    }

    function renderNextPreview(churchName, nextLive, message) {
      const preview = document.getElementById('nextMiniPreview');
      const caption = document.getElementById('nextPreviewLabel');
      if (!renderHymnFrame(preview, nextLive, true)) {
        preview.innerHTML = nextLive ? buildSlideHTML(nextLive, churchName, true, true)
          : '<div class="w-full h-full grid place-items-center bg-slate-950 text-slate-500"><span aria-hidden="true">—</span></div>';
        if (nextLive) {
          applyCustomBackground(preview, nextLive);
          fitLandscapePhoto(preview);
        }
      }
      caption.textContent = message;
    }

    function renderProjectorStage(live, churchName, previewStage) {
      const stage = previewStage || document.getElementById('projectorStage');
      if (!stage) return;
      const current = live.slides[live.slideIndex];
      if (!previewStage) syncHymnAudio(live, current);
      if (live.mode === 'slide' && current?.type === 'hymn' && !current.audioOnly && current.url?.startsWith('file:///')) {
        delete stage.dataset.video;
        stage.querySelector('video')?.pause();
        renderHymnFrame(stage, live, false, !previewStage);
        return;
      }
      hymnFrames.delete(stage);
      if (live.mode === 'slide' && current?.type === 'video' && current.url?.startsWith('file:///')) {
        const key = `${live.playbackRun}:${live.slideIndex}:${current.id}`;
        if (stage.dataset.video === key) {
          stage.querySelector('video').volume = live.volume ?? 1;
          return;
        }
        stage.querySelector('video')?.pause();
        const video = document.createElement('video');
        video.className = 'w-full h-full bg-black object-contain';
        video.controls = true;
        video.autoplay = !previewStage;
        video.muted = Boolean(previewStage);
        video.volume = live.volume ?? 1;
        if (!previewStage) {
          const { playbackRun, slideIndex } = live;
          video.onended = () => notifyMediaEnded(current, playbackRun, slideIndex);
          video.ontimeupdate = () => reportProgress(video, current.id, playbackRun);
        }
        video.playsInline = true;
        video.src = current.url;
        video.addEventListener('error', () => {
          if (!previewStage) window.desktopProjection.reportVideoError();
          const status = document.createElement('p');
          status.className = 'text-white text-xl p-8';
          status.textContent = 'No se pudo reproducir el video.';
          stage.replaceChildren(status);
        }, { once: true });
        stage.dataset.video = key;
        stage.replaceChildren(video);
        return;
      }
      delete stage.dataset.video;
      const previousVideo = stage.querySelector('video');
      if (previousVideo) previousVideo.pause();
      stage.innerHTML = buildSlideHTML(live, churchName, false, Boolean(previewStage));
      applyCustomBackground(stage, live);
      fitLandscapePhoto(stage);
    }

    function clearPreviewStage(stage) {
      hymnFrames.delete(stage);
      stage.querySelector('video')?.pause();
      delete stage.dataset.video;
      stage.replaceChildren();
    }

    let hymnPlayback;

    function stopStageHymnAudio() {
      const audio = document.getElementById('projectorHymnAudio');
      if (!audio.hasAttribute('src')) return;
      audio.pause();
      audio.removeAttribute('src');
      audio.ontimeupdate = null;
      audio.onended = null;
      hymnPlayback = null;
      audio.load();
    }

    function followHymnAudio(audio, playback) {
      if (audio.seeking || playback.pending !== null) return;
      const elapsed = audio.currentTime * 1000;
      const cue = playback.cues.findLast(item => item.ms <= elapsed);
      if (!cue || cue.index === playback.index) return;
      playback.pending = cue.index;
      window.dispatchEvent(new CustomEvent('hymn-audio-cue', {
        detail: { id: playback.id, run: playback.run, seekRun: playback.seekRun, index: cue.index }
      }));
    }

    function syncHymnAudio(live, slide) {
      if (live.mode !== 'slide' || slide?.type !== 'hymn' || !slide.audioUrl?.startsWith('file:///')) {
        stopStageHymnAudio();
        return;
      }
      const audio = document.getElementById('projectorHymnAudio');
      audio.muted = live.hymnMuted !== false;
      audio.volume = live.volume ?? 1;
      const key = `${live.playbackRun}:${slide.id}`;
      const seekRun = live.hymnSeekRun ?? 0;
      if (hymnPlayback?.key === key) {
        hymnPlayback.index = live.slideIndex;
        if (hymnPlayback.pending === live.slideIndex) hymnPlayback.pending = null;
        if (hymnPlayback.seekRun !== seekRun) {
          hymnPlayback.seekRun = seekRun;
          hymnPlayback.pending = null;
          if (Number.isInteger(slide.cueMs)) audio.currentTime = slide.cueMs / 1000;
        }
        return;
      }

      const cues = [];
      if (Number.isInteger(slide.cueMs)) {
        live.slides.forEach((item, index) => {
          if (item.id === slide.id && Number.isInteger(item.cueMs)) cues.push({ index, ms: item.cueMs });
        });
      }
      const playback = { key, id: slide.id, run: live.playbackRun ?? 0, seekRun, index: live.slideIndex, cues, pending: null };
      hymnPlayback = playback;
      audio.ontimeupdate = () => {
        reportProgress(audio, playback.id, playback.run);
        if (cues.length) followHymnAudio(audio, playback);
      };
      audio.onended = () => notifyMediaEnded(slide, playback.run, playback.index);
      audio.src = slide.audioUrl;
      if (slide.cueMs > 0) audio.currentTime = slide.cueMs / 1000;
      audio.play().catch(error => {
        if (error.name !== 'AbortError') window.desktopProjection.reportHymnError();
      });
    }

    function reportProgress(media, id, run) {
      if (!Number.isFinite(media.duration) || !media.duration) return;
      window.dispatchEvent(new CustomEvent('projection-media-progress', {
        detail: { id, run, elapsed: media.currentTime, duration: media.duration }
      }));
    }

    function notifyMediaEnded(slide, run, index) {
      window.dispatchEvent(new CustomEvent('projection-media-ended', { detail: { id: slide.id, run, index } }));
    }

    function toggleStageHymn() {
      const audio = document.getElementById('projectorHymnAudio');
      if (!audio.hasAttribute('src')) return;
      if (audio.paused) audio.play().catch(() => window.desktopProjection.reportHymnError());
      else audio.pause();
    }

    function toggleStageVideo() {
      const video = document.querySelector('#projectorStage video');
      if (!video) return;
      if (video.paused) video.play().catch(() => window.desktopProjection.reportVideoError());
      else video.pause();
    }

    return { THEMES, escapeHtml, renderAnnouncementDraft, renderLivePreview, renderNextPreview, renderProjectorStage, clearPreviewStage, stopStageHymnAudio, toggleStageHymn, toggleStageVideo };
})();
