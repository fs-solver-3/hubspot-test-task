# Setup — sandbox to live page

Order matters: the form must exist before the module can reference it, and the
properties must exist before the form can map to them.

## 0. Prerequisites

```bash
npm install                 # installs the HubSpot CLI locally
npx hs init                 # authenticate against the CMS Developer Sandbox
```

`npx hs init` writes `hubspot.config.yml` in the repo root. **That file holds a
personal access key and is gitignored — do not commit it.**

## 1. CRM properties + dispatch form

Create a private app (Settings → Integrations → Private Apps) with scopes
`crm.schemas.contacts.*`, `crm.schemas.deals.*`, `forms`, then:

```bash
node scripts/setup-portal.mjs --dry-run      # see what will be sent
HUBSPOT_PRIVATE_APP_TOKEN=pat-xxxx node scripts/setup-portal.mjs
```

This creates, idempotently:

- contact properties `plumbing_service_type`, `urgency_level`,
  `estimated_quote_amount` (plus a `Plumbing dispatch` group)
- the same three on deals, for reporting
- the form from [crm/dispatch-form.json](../crm/dispatch-form.json)

The script prints the new form GUID. Building these by hand in the UI is
equally valid — the field **names** are what matter, not how they got there.

## 2. HubDB table

```bash
npx hs hubdb create hubdb/service_areas.hubdb.json
```

Note the table ID it prints, then publish the table (HubDB only serves
published rows to pages):

```bash
npx hs hubdb fetch <TABLE_ID> ./hubdb        # optional: pull back down
```

Publish from **Content → HubDB → Service areas → Publish**.

## 3. Upload the theme

```bash
npx hs upload rapid-response-plumbing rapid-response-plumbing
```

Or, while developing:

```bash
npm run watch        # npx hs watch rapid-response-plumbing rapid-response-plumbing
```

## 4. Create the page

1. **Marketing → Landing Pages → Create**.
2. Pick the **Rapid Response Plumbing** theme, template
   **Service Estimator & Dispatch (coded)**.
3. In the page editor, open the **Service estimator & dispatch form** module:
   - set the **Dispatch form** field to the form from step 1;
   - the service rows, prices, multipliers and call-out fee are all editable
     here — nothing about pricing lives in code.
4. Open the **Service areas (HubDB)** module and select the `service_areas`
   table from step 2.
5. Publish. The URL is `https://<sandbox>.hs-sites.com/<slug>`.

## 5. Workflow

Build it from [doc/WORKFLOW.md](./WORKFLOW.md). There is no public create API
for workflows, so this is the one step that is genuinely manual.

## Verifying

```bash
npx hs upload rapid-response-plumbing rapid-response-plumbing   # should report no errors
```

Then on the live page:

- change service / urgency / add-ons and watch the estimate panel update;
- expand **See the full price list** — that table is rendered entirely by HubL,
  so it proves the server-side pricing path works;
- disable JavaScript and reload: the page still renders, with the HubL price
  table as the fallback;
- submit the form and check the contact, the deal, and the workflow history.

## Gotchas hit while building this

- **Hidden form fields do not exist at first paint.** The HubSpot forms script
  injects them after the module initialises, so `module.js` re-syncs on the
  `hsFormCallback` / `onFormReady` message and via a `MutationObserver`, not
  just on `DOMContentLoaded`.
- **Setting `input.value` is not enough.** The forms script tracks its own
  state, so each write dispatches `input` and `change` events.
- **`module.js` loads once per page, not once per module instance.** Everything
  is keyed off `[data-rrp-estimator]` roots with state on the element, so two
  estimators on one page do not fight.
- **HubDB serves published rows only.** An unpublished table renders the
  module's empty state, which looks like a broken module but is not.
- **`{% set %}` inside a `{% for %}` accumulates in HubL**, unlike Jinja2. The
  summary subtotal and the region list both rely on that.
