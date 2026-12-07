// Shows Windows or Mac steps. Starts with the visitor's own system; the buttons switch it.
(function () {
  var body = document.body;
  function setOs(os) {
    body.setAttribute('data-os', os);
    document.querySelectorAll('.os-switch [data-set-os]').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.getAttribute('data-set-os') === os));
    });
  }
  var ua = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent;
  setOs(/mac/i.test(ua) ? 'mac' : 'win');
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-set-os]');
    if (t) setOs(t.getAttribute('data-set-os'));
  });
})();
