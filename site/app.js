// Shows Mac or Windows steps. Starts on Mac; the buttons switch it.
(function () {
  var body = document.body;
  function setOs(os) {
    body.setAttribute('data-os', os);
    document.querySelectorAll('.os-switch [data-set-os]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-set-os') === os));
    });
  }
  setOs('mac');
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-set-os]');
    if (t) setOs(t.getAttribute('data-set-os'));
  });
})();
