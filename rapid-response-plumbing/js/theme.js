/**
 * Rapid Response Plumbing — theme-level JS.
 * Module behaviour lives in each module's module.js; this only handles
 * cross-page niceties.
 */
(function () {
  'use strict';

  // Smooth-scroll in-page anchors while respecting reduced-motion.
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href^="#"]');
    if (!link) return;

    var id = link.getAttribute('href');
    if (!id || id === '#') return;

    var target = document.querySelector(id);
    if (!target) return;

    event.preventDefault();
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  });
})();
