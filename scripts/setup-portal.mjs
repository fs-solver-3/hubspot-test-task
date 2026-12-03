#!/usr/bin/env node
/**
 * Creates the CRM properties and the dispatch form this theme depends on.
 *
 *   HUBSPOT_PRIVATE_APP_TOKEN=pat-... node scripts/setup-portal.mjs
 *   node scripts/setup-portal.mjs --dry-run      # print what would be sent
 *
 * Private app scopes required:
 *   crm.schemas.contacts.write   crm.schemas.contacts.read
 *   crm.schemas.deals.write      crm.schemas.deals.read
 *   forms
 *
 * Safe to re-run: anything that already exists is reported as "exists" and
 * skipped rather than failing the run.
 *
 * HubDB is deliberately not handled here — `hs hubdb create` is the supported
 * path for hubdb/service_areas.hubdb.json and gets the draft/publish dance
 * right. The workflow is not handled either: HubSpot has no public create API
 * for workflows, so doc/WORKFLOW.md is the build sheet for that step.
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://api.hubapi.com';

const DRY_RUN = process.argv.includes('--dry-run');
const TOKEN = process.env.HUBSPOT_PRIVATE_APP_TOKEN;

if (!TOKEN && !DRY_RUN) {
  console.error('Missing HUBSPOT_PRIVATE_APP_TOKEN.\n');
  console.error('  Settings > Integrations > Private Apps > Create private app');
  console.error('  then: HUBSPOT_PRIVATE_APP_TOKEN=pat-... node scripts/setup-portal.mjs');
  process.exit(1);
}

const counts = { created: 0, exists: 0, failed: 0 };

function log(status, label, detail = '') {
  const mark = { created: '+', exists: '=', failed: '!', dry: '~' }[status] || '-';
  console.log(`  ${mark} ${label}${detail ? '  ' + detail : ''}`);
}

/** POST that treats "already exists" as success, because re-runs are normal. */
async function post(path, body, label) {
  if (DRY_RUN) {
    log('dry', label, `POST ${path}`);
    return { skipped: true };
  }

  const response = await fetch(BASE + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (response.ok) {
    counts.created++;
    log('created', label);
    return response.json();
  }

  const text = await response.text();
  const alreadyExists =
    response.status === 409 ||
    /already exists|duplicate|PROPERTY_ALREADY_EXISTS|has already been used/i.test(text);

  if (alreadyExists) {
    counts.exists++;
    log('exists', label);
    return { exists: true };
  }

  counts.failed++;
  log('failed', label, `HTTP ${response.status} ${text.slice(0, 220)}`);
  return { failed: true };
}

async function readJson(relativePath) {
  const raw = await readFile(join(ROOT, relativePath), 'utf8');
  return JSON.parse(raw);
}

async function main() {
  console.log(DRY_RUN ? '\nDry run — nothing will be sent.\n' : '\nSetting up portal objects...\n');

  const schema = await readJson('crm/properties.json');

  console.log('Property groups');
  for (const group of schema.groups) {
    const { objectType, ...payload } = group;
    await post(`/crm/v3/properties/${objectType}/groups`, payload, `${objectType}: ${payload.name}`);
  }

  console.log('\nProperties');
  for (const property of schema.properties) {
    const { objectType, ...payload } = property;
    await post(`/crm/v3/properties/${objectType}`, payload, `${objectType}: ${payload.name}`);
  }

  console.log('\nForm');
  const form = await readJson('crm/dispatch-form.json');
  delete form._comment;
  const created = await post('/marketing/v3/forms/', form, form.name);

  if (created && created.id) {
    console.log(`\n  Form GUID: ${created.id}`);
    console.log('  Select it in the estimator module\'s "Dispatch form" field.');
  }

  console.log(
    `\nDone — ${counts.created} created, ${counts.exists} already present, ${counts.failed} failed.`
  );

  if (counts.failed > 0) process.exitCode = 1;

  console.log('\nStill to do by hand:');
  console.log('  1. hs hubdb create hubdb/service_areas.hubdb.json   (then publish the table)');
  console.log('  2. Build the routing workflow from doc/WORKFLOW.md  (no public create API)');
  console.log('  3. hs upload rapid-response-plumbing rapid-response-plumbing');
}

main().catch((error) => {
  console.error('\nUnexpected failure:', error.message);
  process.exit(1);
});
