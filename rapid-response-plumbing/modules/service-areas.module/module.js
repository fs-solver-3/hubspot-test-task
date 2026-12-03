/**
 * Service areas (HubDB) — client-side ZIP/city filter.
 *
 * Server-side filtering already happened in module.html via the
 * hubdb_table_rows() query; this only narrows the rendered rows as the
 * visitor types, so it degrades to "everything visible" without JS.
 */
(function () {
  'use strict';

  function initAreas(root) {
    if (root.dataset.rrpReady === 'true') return;
    root.dataset.rrpReady = 'true';

    var search = root.querySelector('[data-rrp-areas-search]');
    if (!search) return;

    var cards = root.querySelectorAll('[data-rrp-area]');
    var groups = root.querySelectorAll('[data-rrp-areas-group]');
    var status = root.querySelector('[data-rrp-areas-status]');
    var empty = root.querySelector('[data-rrp-areas-empty]');

    function apply() {
      var term = search.value.trim().toLowerCase();
      var shown = 0;

      for (var i = 0; i < cards.length; i++) {
        var match = !term || (cards[i].dataset.haystack || '').indexOf(term) !== -1;
        cards[i].hidden = !match;
        if (match) shown++;
      }

      // Hide a region heading once all of its rows are filtered out.
      for (var g = 0; g < groups.length; g++) {
        groups[g].hidden = !groups[g].querySelector('[data-rrp-area]:not([hidden])');
      }

      if (empty) empty.hidden = shown !== 0;

      if (status) {
        if (!term) {
          status.textContent = '';
        } else if (shown === 0) {
          status.textContent = 'No match for "' + search.value.trim() + '".';
        } else {
          status.textContent = shown + (shown === 1 ? ' area matches.' : ' areas match.');
        }
      }
    }

    var timer = null;
    search.addEventListener('input', function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(apply, 120);
    });

    search.addEventListener('search', apply);
  }

  function initAll() {
    var roots = document.querySelectorAll('[data-rrp-areas]');
    for (var i = 0; i < roots.length; i++) initAreas(roots[i]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
