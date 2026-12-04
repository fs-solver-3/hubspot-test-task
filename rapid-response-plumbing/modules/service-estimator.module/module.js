/**
 * Service estimator & dispatch form.
 *
 * module.js is loaded once per page, not once per module instance, so this
 * initialises every [data-rrp-estimator] root it finds and keeps state on the
 * element rather than in a module-level variable.
 *
 * Pricing inputs come from data-* attributes rendered by module.html, which
 * means HubL field values stay the single source of truth for pricing — there
 * is no duplicated price table in JS.
 *
 * On every change the live total is written into three hidden HubSpot form
 * fields:
 *   plumbing_service_type   <- selected service's CRM value
 *   urgency_level           <- emergency | standard
 *   estimated_quote_amount  <- point estimate (number, no currency symbol)
 */
(function () {
  'use strict';

  var CRM_FIELDS = {
    service: 'plumbing_service_type',
    urgency: 'urgency_level',
    amount: 'estimated_quote_amount'
  };

  /**
   * Forms built in HubSpot's new editor render as controlled components that
   * submit their own internal state, so writing to the DOM input is ignored
   * at submit time. HubSpotFormsV4.setFieldValue() writes into that state and
   * is the only supported way in. Legacy (v2) forms have no such API and are
   * handled by the DOM path in setField().
   */
  var v4Forms = [];
  var renderers = [];

  function rerenderAll() {
    for (var i = 0; i < renderers.length; i++) renderers[i]();
  }

  function captureV4Form(event) {
    var api = window.HubSpotFormsV4;
    var form = api && api.getFormFromEvent ? api.getFormFromEvent(event) : null;

    if (form && v4Forms.indexOf(form) === -1) v4Forms.push(form);
    rerenderAll();
  }

  window.addEventListener('hs-form-event:on-ready', captureV4Form);
  // Multi-step forms re-mount fields on navigation, discarding set values.
  window.addEventListener('hs-form-event:on-interaction:navigate', rerenderAll);

  function num(value, fallback) {
    var parsed = parseFloat(value);
    return isFinite(parsed) ? parsed : (fallback || 0);
  }

  function money(currency, value) {
    return currency + Math.round(value).toLocaleString();
  }

  /**
   * Finds a HubSpot form input by property name.
   * Legacy (v2) forms name inputs after the property; forms built in the new
   * editor (v4) namespace them by object type, e.g. "0-1/urgency_level".
   * Match both so the module works with either.
   */
  function findField(root, name) {
    return root.querySelector('[name="' + name + '"]') ||
           root.querySelector('[name$="/' + name + '"]');
  }

  /**
   * Writes a value through the native setter rather than assigning .value.
   * Forms from the new editor are React-controlled: React tracks its own
   * state and submits that, so a plain `input.value = x` updates the DOM but
   * is ignored at submit time. Going through the prototype setter makes
   * React's change tracker observe the write, so the dispatched input event
   * updates component state too. Harmless on legacy forms.
   */
  function writeValue(input, value) {
    var proto = input instanceof window.HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    var descriptor = Object.getOwnPropertyDescriptor(proto, 'value');

    if (descriptor && descriptor.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
  }

  /**
   * v4 field ids are namespaced by object type ("0-1/" = contact), and
   * setFieldValue() only accepts the namespaced id: called with the bare
   * property name it throws, the value never reaches the form's state, and
   * the submission arrives with the hidden fields empty.
   */
  var CONTACT_PREFIX = '0-1/';

  function setV4Field(form, name, value) {
    var ids = name.indexOf('/') === -1 ? [CONTACT_PREFIX + name, name] : [name];
    for (var i = 0; i < ids.length; i++) {
      try {
        form.setFieldValue(ids[i], value);
        return true;
      } catch (err) {
        // Not a field id on this form; try the next spelling.
      }
    }
    return false;
  }

  /** Sets a HubSpot form field by property name, v4 state first then DOM. */
  function setField(root, name, value) {
    var written = false;
    var i;

    for (i = 0; i < v4Forms.length; i++) {
      if (setV4Field(v4Forms[i], name, String(value))) written = true;
    }

    var input = findField(root, name);
    if (input) {
      writeValue(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      written = true;
    }

    return written;
  }

  function initEstimator(root) {
    if (root.dataset.rrpReady === 'true') return;
    root.dataset.rrpReady = 'true';

    var currency = root.dataset.currency || '$';
    var tripFee = num(root.dataset.tripFee, 0);
    var spread = num(root.dataset.spread, 0) / 100;
    var showRange = root.dataset.showRange === 'true';

    var amountEl = root.querySelector('[data-rrp-amount]');
    var linesEl = root.querySelector('[data-rrp-lines]');
    var badgeEl = root.querySelector('[data-rrp-tier-badge]');
    var formEl = root.querySelector('[data-rrp-form]');

    var serviceInputs = root.querySelectorAll('[data-rrp-service]');
    var urgencyInputs = root.querySelectorAll('[data-rrp-urgency]');
    var addonInputs = root.querySelectorAll('[data-rrp-addon]');

    if (!serviceInputs.length || !urgencyInputs.length) return;

    function checked(list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].checked) return list[i];
      }
      return list[0] || null;
    }

    function quote() {
      var service = checked(serviceInputs);
      var urgency = checked(urgencyInputs);

      var base = num(service && service.dataset.base, 0);
      var multiplier = num(urgency && urgency.dataset.multiplier, 1);
      var callout = num(urgency && urgency.dataset.callout, 0);

      var addons = [];
      var addonTotal = 0;
      for (var i = 0; i < addonInputs.length; i++) {
        if (!addonInputs[i].checked) continue;
        var price = num(addonInputs[i].dataset.price, 0);
        addonTotal += price;
        addons.push({ label: addonInputs[i].dataset.label || 'Add-on', price: price });
      }

      var subtotal = base + addonTotal + tripFee;
      var total = subtotal * multiplier + callout;

      return {
        serviceLabel: (service && service.dataset.label) || '',
        serviceValue: (service && service.value) || '',
        urgencyLabel: (urgency && urgency.dataset.label) || '',
        urgencyValue: (urgency && urgency.value) || '',
        isEmergency: callout > 0 || multiplier > num(urgencyInputs[0].dataset.multiplier, 1),
        base: base,
        addons: addons,
        multiplier: multiplier,
        callout: callout,
        total: total
      };
    }

    function renderLines(q) {
      if (!linesEl) return;

      var rows = [{ label: q.serviceLabel, value: money(currency, q.base) }];

      q.addons.forEach(function (addon) {
        rows.push({ label: addon.label, value: '+' + money(currency, addon.price) });
      });

      if (tripFee > 0) {
        rows.push({ label: 'Trip fee', value: '+' + money(currency, tripFee) });
      }

      if (q.multiplier !== 1) {
        rows.push({ label: q.urgencyLabel + ' rate', value: '×' + q.multiplier });
      }

      if (q.callout > 0) {
        rows.push({ label: 'Call-out fee', value: '+' + money(currency, q.callout) });
      }

      rows.push({ label: 'Estimated total', value: money(currency, q.total), total: true });

      linesEl.textContent = '';
      rows.forEach(function (row) {
        var li = document.createElement('li');
        li.className = 'rrp-est__line' + (row.total ? ' rrp-est__line--total' : '');

        var label = document.createElement('span');
        label.textContent = row.label;

        var value = document.createElement('span');
        value.textContent = row.value;

        li.appendChild(label);
        li.appendChild(value);
        linesEl.appendChild(li);
      });
    }

    function render() {
      var q = quote();

      if (amountEl) {
        amountEl.textContent = (showRange && spread > 0)
          ? money(currency, q.total * (1 - spread)) + '–' + money(currency, q.total * (1 + spread))
          : money(currency, q.total);
      }

      renderLines(q);

      if (badgeEl) {
        badgeEl.textContent = q.urgencyLabel;
        badgeEl.classList.toggle('rrp-est__badge--emergency', q.isEmergency);
      }

      if (formEl) {
        setField(formEl, CRM_FIELDS.service, q.serviceValue);
        setField(formEl, CRM_FIELDS.urgency, q.urgencyValue);
        // Point estimate, not the display range — the Deal amount needs a number.
        setField(formEl, CRM_FIELDS.amount, Math.round(q.total));
      }
    }

    root.addEventListener('change', function (event) {
      if (event.target.matches('[data-rrp-service], [data-rrp-urgency], [data-rrp-addon]')) {
        render();
      }
    });

    // Re-sync when the HubSpot form finishes rendering: the hidden inputs do
    // not exist in the DOM until then, so the first render() cannot fill them.
    window.addEventListener('message', function (event) {
      if (!event.data || event.data.type !== 'hsFormCallback') return;
      if (event.data.eventName === 'onFormReady') render();
    });

    if (formEl) {
      var observer = new MutationObserver(function () {
        if (findField(formEl, CRM_FIELDS.amount)) {
          render();
          observer.disconnect();
        }
      });
      observer.observe(formEl, { childList: true, subtree: true });
    }

    // Last line of defence: make sure what gets posted matches what is shown.
    root.addEventListener('submit', render, true);

    renderers.push(render);
    render();
  }

  function initAll() {
    var roots = document.querySelectorAll('[data-rrp-estimator]');
    for (var i = 0; i < roots.length; i++) initEstimator(roots[i]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
