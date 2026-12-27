(() => {
    'use strict';

    const transport = window.chrome?.webview;
    if (!transport) return;
    const send = (action, data = {}) => transport.postMessage({ action, ...data });
    const listen = (type, callback) => {
      transport.addEventListener('message', event => {
        if (event.data?.type === type) callback(event.data);
      });
    };

    window.desktopProjection = {
      openProjector: payload => send('open', { payload }),
      closeProjector: () => send('close'),
      sendLiveUpdate: payload => send('live', { payload }),
      onLiveUpdate(callback) {
        listen('LIVE_UPDATE', callback);
        send('ready');
      },
      moveSlide: direction => send('arrow', { direction }),
      onArrow: callback => listen('DESKTOP_ARROW', data => callback(data.direction)),
      onProjectorChanged: callback => listen('DESKTOP_PROJECTOR', data => callback(data.connected)),
      onNotice: callback => listen('DESKTOP_NOTICE', data => callback(data.text)),
      checkForUpdates: () => send('check-updates'),
      onUpdateStatus: callback => listen('DESKTOP_UPDATE_STATUS', data => callback(data.status)),
      pickVideo: () => send('pick-mp4'),
      onVideo: callback => listen('DESKTOP_VIDEO_SELECTED', data => callback(data.video)),
      pickPresentation: () => send('pick-presentation'),
      onPresentation: callback => listen('DESKTOP_PRESENTATION_SELECTED', callback),
      onPresentationBusy: callback => listen('DESKTOP_PRESENTATION_BUSY', data => callback(data.busy)),
      loadHymnLibrary: () => send('load-hymn-library'),
      refreshHymnTimes: () => send('refresh-hymn-times'),
      pickHymnLibrary: () => send('pick-hymn-library'),
      pickHymnTimes: () => send('pick-hymn-times'),
      selectHymn: (number, mode, queue, audioOnly) => send('select-hymn', { number, mode, queue, audioOnly }),
      onHymnLibrary: callback => listen('DESKTOP_HYMN_LIBRARY', callback),
      onHymnBusy: callback => listen('DESKTOP_HYMN_BUSY', data => callback(data.busy)),
      onHymnSelected: callback => listen('DESKTOP_HYMN_SELECTED', callback),
      reportHymnError: () => send('hymn-error'),
      sendHymnCue: slide => send('hymn-cue', { slide }),
      onHymnCue: callback => listen('DESKTOP_HYMN_CUE', data => callback(data.slide)),
      startPowerPoint: id => send('start-powerpoint', { id }),
      stopPowerPoint: () => send('stop-powerpoint'),
      movePowerPoint: direction => send('powerpoint-step', { direction }),
      onPowerPointChanged: callback => listen('DESKTOP_POWERPOINT', callback),
      toggleVideo: () => send('toggle-mp4'),
      onVideoToggle: callback => listen('DESKTOP_TOGGLE_MP4', callback),
      windowAction: action => send('window-' + action),
      sendMediaProgress: slide => send('media-progress', { slide }),
      onMediaProgress: callback => listen('DESKTOP_MEDIA_PROGRESS', data => callback(data.slide)),
      sendMediaEnded: slide => send('media-ended', { slide }),
      onMediaEnded: callback => listen('DESKTOP_MEDIA_ENDED', data => callback(data.slide)),
      toggleHymn: () => send('toggle-hymn'),
      onHymnToggle: callback => listen('DESKTOP_TOGGLE_HYMN', callback),
      reportVideoError: () => send('video-error')
    };
})();
