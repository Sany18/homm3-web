// Minimal stand-in for the site's loader (the real one registers the service worker, cloud saves, the site menu).
// Enough for the page to run locally: the loading screen text and progress bar, errors to the console, no worker.
(function () {
  function attach(root) {
    var progress = root.querySelector('.progress');
    var bar = progress && progress.querySelector('i');
    var status = root.querySelector('.status');
    return {
      set: function (label, info) {
        var percent = info && typeof info.percent === 'number' ? Math.max(0, Math.min(100, Math.round(info.percent))) : null;
        if (progress) progress.dataset.indeterminate = percent === null ? 'true' : 'false';
        if (bar && percent !== null) bar.style.width = percent + '%';
        var text = label + (percent !== null ? ' ' + percent + '%' : '');
        if (status) status.textContent = text;
        return text;
      },
    };
  }
  window.AlterLoader = {
    attach: attach,
    workerReady: Promise.resolve(false),
    reportError: function (game, message) { console.error('[' + game + '] ' + message); },
    reportConsole: function () {},
    exitGame: function () { location.href = '/'; },
    leave: function () { location.href = '/'; },
    watchUpdate: function () {},
    applyUpdate: function () { location.reload(); },
    resources: function () {},
  };
})();
