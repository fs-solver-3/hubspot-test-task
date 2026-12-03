# Service Estimator & Dispatch — HubSpot CMS mini project

A mobile-first landing page in a custom coded CMS theme. Visitors pick a
service, set urgency, and get an instant estimate; submitting sends them to the
CRM against three custom properties, and a branching workflow creates the Deal
and routes Emergency separately from Standard.

## The three links

| | |
| --- | --- |
| **Live page** | `https://<sandbox>.hs-sites.com/service-estimator` _(fill in after publishing)_ |
| **Code** | this repository |
| **Loom (90s)** | _(fill in after recording)_ |

> The three deliverables that need a HubSpot sandbox — the live URL, the
> workflow built in Automation, and the Loom — are the steps that can't be done
> from a repo. Everything they depend on is here and scripted:
> [doc/SETUP.md](doc/SETUP.md) takes a clean sandbox to a published page, and
> [doc/WORKFLOW.md](doc/WORKFLOW.md) is the build sheet for the workflow.

## What's here

```
rapid-response-plumbing/          the theme (this is what gets uploaded)
├── theme.json  fields.json       theme settings + brand/typography/layout fields
├── css/                          reset + theme chrome (no HubL — see note below)
├── js/theme.js
├── templates/
│   ├── layouts/base.html         theme fields -> CSS custom properties
│   ├── partials/footer.html
│   └── service-estimator-landing.html    coded page template
└── modules/
    ├── service-estimator.module/ the estimator + CRM-wired form
    ├── service-areas.module/     HubDB-backed coverage section
    └── site-nav.module/

crm/properties.json               the 3 custom properties (contact + deal)
crm/dispatch-form.json            Forms v3 payload for the dispatch form
hubdb/service_areas.hubdb.json    table schema + 12 seed rows
scripts/setup-portal.mjs          creates properties + form, idempotently
doc/SETUP.md                      sandbox -> live page
doc/WORKFLOW.md                   Emergency vs Standard build sheet
doc/TASK.md                       the original brief
```

## Against the brief

**Mobile-friendly page in a custom theme, not drag-and-drop-only.**
[service-estimator-landing.html](rapid-response-plumbing/templates/service-estimator-landing.html)
is a coded template: hero, estimator and service areas are fixed `{% module %}`
placements so the layout can't be broken in the editor. Copy stays editable
through inline `{% text %}` / `{% richtext %}` tags, and one `dnd_area` is left
at the bottom for marketing to add testimonials or FAQ without a developer.
Responsive work is done with CSS Grid plus **container queries** on both custom
modules, so each one reflows to the space it's actually given rather than to the
viewport.

**Custom HubL module with editable options/pricing and loops/conditionals.**
[service-estimator.module](rapid-response-plumbing/modules/service-estimator.module)
has all four files. `fields.json` exposes a `services` repeater (name, CRM
value, icon, flat-or-hourly rate type, base price, typical hours, "most
requested" flag), an `addons` repeater, both urgency tiers with their
multipliers and call-out fee, and the pricing display options — no price is
hard-coded anywhere.

The estimate is computed **twice, on purpose**:

- In HubL at render time, for every service × urgency pair. That produces the
  per-card "from $X", the initial summary panel, and the full price-list table
  under *See the full price list*. Loops over `module.services` and
  `module.addons`, conditionals on `rate_type`, `popular`, `show_range` and the
  multiplier, and a `{% macro %}` for the icon set.
- In `module.js`, live, as the visitor changes selection.

The JS reads its numbers from `data-*` attributes rendered by HubL, so the field
values stay the single source of truth — there's no price table duplicated in
JavaScript, and the page still works with JS off.

**HubDB-backed service area section.**
[service-areas.module](rapid-response-plumbing/modules/service-areas.module)
queries via `hubdb_table_rows()` with the filter assembled in HubL, so the
"24/7 cover only" toggle filters server-side instead of hiding rows with CSS.
Region grouping, the coverage/response-time stats and the distinct region list
are all derived in HubL from the fetched rows — one query, not one per region.
The ZIP lookup on top is progressive enhancement.

**Form → custom CRM properties → Contact + Deal → branching workflow.**
The form carries `plumbing_service_type`, `urgency_level` and
`estimated_quote_amount` as hidden fields; `module.js` writes the live estimate
into them (dispatching `input`/`change` so the forms script notices, and
re-syncing on `onFormReady` because the inputs don't exist at first paint). The
form creates or updates the Contact natively; the workflow branches on
`urgency_level`, creates the Deal with `amount` from
`estimated_quote_amount` — which is why the JS writes a plain rounded number,
not the display range — then rotates owner, notifies, and tasks differently per
branch, with a 20-minute escalation guard on the emergency path.

## Two decisions worth flagging

**CSS files contain no HubL.** Theme fields become CSS custom properties in a
single `<style>` block in the layout, and the stylesheets stay static. It costs
a few hundred bytes inline and buys cacheable CSS, no templating failure that
can take out a whole stylesheet, and files that lint normally.

**Navigation is a repeater, not a `menu` field.** A `menu` field is the right
call in a real portal, but it points at a menu that doesn't exist in a fresh
sandbox — so the theme would land broken on first upload. The trade-off is
noted in the field's help text.

## Running it

```bash
npm install
npx hs init                                              # auth to the sandbox
HUBSPOT_PRIVATE_APP_TOKEN=pat-xxxx npm run setup:crm     # properties + form
npm run hubdb:create                                     # then publish the table
npm run upload                                           # theme -> Design Manager
```

Full walkthrough, including the gotchas hit along the way, in
[doc/SETUP.md](doc/SETUP.md).
