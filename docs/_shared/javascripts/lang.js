(function () {
  function fix() {
    var m = location.pathname.match(/^(.*\/)(en|fr)\/(.*)$/);
    if (!m) return;
    document.querySelectorAll('a[hreflang], a[href*="#switch-lang-"]').forEach(function (a) {
      var l = a.getAttribute('hreflang') || (a.getAttribute('href').match(/#switch-lang-(\w+)/) || [])[1];
      if (l) a.href = m[1] + l + '/' + m[3] + (a.hasAttribute('hreflang') ? location.hash : '');
    });
  }
  document.addEventListener('DOMContentLoaded', fix);
  window.addEventListener('hashchange', fix);
})();
