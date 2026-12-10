#!/usr/bin/env node
/**
 * Fills Atout's App Store Connect listing from store/listing.json and the
 * screenshots in store/screenshots, through the App Store Connect API.
 *
 *   node store/asc.mjs check        # read only
 *   node store/asc.mjs fill         # writes the listing
 *   node store/asc.mjs beta [build] # external TestFlight: test info, group, Beta App Review
 *
 * Nothing private lives in the repo (it is public): ASC_KEY_ID, ASC_ISSUER_ID and the
 * review contact (ASC_CONTACT_FIRST, _LAST, _PHONE, _EMAIL, never published by Apple)
 * come from the environment or from ~/.appstoreconnect/atout.env, and the private key
 * from ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8. Without ASC_ISSUER_ID, the
 * key is used as an individual key.
 * Running `fill` or `beta` again is safe: they update what exists (`fill` replaces the
 * screenshots) and never submit twice.
 *
 * Not in the API, so done by hand in App Store Connect: App Privacy ("Data Not
 * Collected") and the EU trader status.
 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const listing = JSON.parse(readFileSync(join(here, 'listing.json'), 'utf8'));
const API = 'https://api.appstoreconnect.apple.com';

// ───────────────────────────── auth ─────────────────────────────

const envFile = join(homedir(), '.appstoreconnect/atout.env');
/** KEY="value" lines (the shell can source the same file). */
const saved = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, 'utf8')
        .split('\n')
        .filter((l) => l.includes('='))
        .map((l) => {
          const at = l.indexOf('=');
          return [l.slice(0, at).trim(), l.slice(at + 1).trim().replace(/^"(.*)"$/, '$1')];
        }),
    )
  : {};
const env = (name) => process.env[name] ?? saved[name];
/** Where App Review can reach the developer; Apple requires it and never publishes it. */
function contact() {
  const c = { contactFirstName: env('ASC_CONTACT_FIRST'), contactLastName: env('ASC_CONTACT_LAST'), contactPhone: env('ASC_CONTACT_PHONE'), contactEmail: env('ASC_CONTACT_EMAIL') };
  const missing = Object.entries(c).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new Error(`Review contact missing (${missing.join(', ')}): set ASC_CONTACT_FIRST, _LAST, _PHONE and _EMAIL in ${envFile}`);
  return c;
}
const keyId = env('ASC_KEY_ID');
const issuer = env('ASC_ISSUER_ID');
if (!keyId) throw new Error(`Set ASC_KEY_ID (or put it in ${envFile})`);
const privateKey = createPrivateKey(readFileSync(join(homedir(), '.appstoreconnect/private_keys', `AuthKey_${keyId}.p8`)));

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
let cached = { token: '', until: 0 };
function token() {
  const now = Math.floor(Date.now() / 1000);
  if (cached.until > now + 60) return cached.token;
  const payload = issuer ? { iss: issuer, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' } : { sub: 'user', iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' };
  const head = b64({ alg: 'ES256', kid: keyId, typ: 'JWT' }) + '.' + b64(payload);
  const sig = sign('sha256', Buffer.from(head), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { token: `${head}.${sig}`, until: now + 1100 };
  return cached.token;
}

async function api(method, path, body) {
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const why = json?.errors?.map((e) => `${e.code}: ${e.detail ?? e.title}${e.source?.pointer ? ` (${e.source.pointer})` : ''}`).join(' | ') ?? text;
    const err = new Error(`${method} ${path} → ${res.status} ${why}`);
    err.pointers = (json?.errors ?? []).map((e) => e.source?.pointer).filter(Boolean);
    throw err;
  }
  return json;
}
const get = (p) => api('GET', p);
const post = (p, b) => api('POST', p, b);
const patch = (p, b) => api('PATCH', p, b);
const del = (p) => api('DELETE', p);

async function all(path) {
  const out = [];
  let next = path;
  while (next) {
    const page = await get(next);
    out.push(...page.data);
    next = page.links?.next ?? null;
  }
  return out;
}

const log = (...a) => console.log('•', ...a);

// ───────────────────────────── lookups ─────────────────────────────

async function findApp() {
  const apps = await all(`/v1/apps?filter[bundleId]=${encodeURIComponent(listing.bundleId)}`);
  const app = apps.find((a) => a.attributes.bundleId === listing.bundleId);
  if (!app) throw new Error(`No app with bundle ID ${listing.bundleId} in App Store Connect`);
  return app;
}

/** The app info and the iOS version that can still be edited. */
async function editable(app) {
  const infos = await all(`/v1/apps/${app.id}/appInfos`);
  const info = infos.find((i) => !['READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_INFO'].includes(i.attributes.state ?? i.attributes.appStoreState)) ?? infos[0];
  const versions = await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`);
  const version = versions.find((v) => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(v.attributes.appVersionState ?? v.attributes.appStoreState));
  return { info, version };
}

// ───────────────────────────── commands ─────────────────────────────

async function check() {
  const app = await findApp();
  log('App', app.id, app.attributes.name, app.attributes.bundleId, 'primary locale', app.attributes.primaryLocale);
  const bundles = await all(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(listing.bundleId)}`);
  for (const b of bundles.filter((x) => x.attributes.identifier === listing.bundleId)) log('Bundle ID', b.attributes.identifier, '· team (App ID prefix)', b.attributes.seedId, '·', b.attributes.platform);
  for (const b of await all(`/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=10`))
    log('Build', b.attributes.version, '·', b.attributes.processingState, '· uploaded', b.attributes.uploadedDate);
  const { info, version } = await editable(app);
  log('App info', info?.id, JSON.stringify(info?.attributes));
  log('Version', version?.id, JSON.stringify(version?.attributes));
  for (const l of await all(`/v1/appInfos/${info.id}/appInfoLocalizations`)) log('  info locale', l.attributes.locale, l.attributes.name, '|', l.attributes.subtitle ?? '');
  if (version)
    for (const l of await all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)) {
      const shots = [];
      for (const set of await all(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets`))
        for (const s of await all(`/v1/appScreenshotSets/${set.id}/appScreenshots`))
          shots.push(`${set.attributes.screenshotDisplayType}:${s.attributes.assetDeliveryState?.state}${s.attributes.assetDeliveryState?.errors?.length ? ' ' + JSON.stringify(s.attributes.assetDeliveryState.errors) : ''}`);
      const counts = shots.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
      log('  version locale', l.attributes.locale, '| keywords', l.attributes.keywords?.length ?? 0, 'chars | screenshots', JSON.stringify(counts));
    }
  const age = await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`);
  log('Age rating fields', Object.keys(age.data.attributes).join(', '));
}

async function fill() {
  const app = await findApp();
  const { info, version } = await editable(app);
  if (!version) throw new Error('No editable iOS version');

  // App: no third-party content.
  await patch(`/v1/apps/${app.id}`, { data: { type: 'apps', id: app.id, attributes: { contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' } } });
  log('Content rights: no third-party content');

  // Categories.
  const c = listing.categories;
  await patch(`/v1/appInfos/${info.id}`, {
    data: {
      type: 'appInfos',
      id: info.id,
      relationships: {
        primaryCategory: { data: { type: 'appCategories', id: c.primary } },
        primarySubcategoryOne: { data: { type: 'appCategories', id: c.sub1 } },
        primarySubcategoryTwo: { data: { type: 'appCategories', id: c.sub2 } },
      },
    },
  });
  log('Category', c.primary, c.sub1, c.sub2);

  // Name, subtitle, privacy policy, per language.
  const infoLocs = await all(`/v1/appInfos/${info.id}/appInfoLocalizations`);
  for (const [locale, lang] of Object.entries(listing.locales)) {
    const t = listing.texts[lang];
    const attributes = { name: t.name, subtitle: t.subtitle, privacyPolicyUrl: t.privacyPolicyUrl };
    const found = infoLocs.find((l) => l.attributes.locale === locale);
    if (found) await patch(`/v1/appInfoLocalizations/${found.id}`, { data: { type: 'appInfoLocalizations', id: found.id, attributes } });
    else await post('/v1/appInfoLocalizations', { data: { type: 'appInfoLocalizations', attributes: { locale, ...attributes }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } } });
    log('App info', locale, t.name);
  }

  // Age rating: nothing to declare (4+).
  const age = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
  const ENUMS = new Set([
    'alcoholTobaccoOrDrugUseOrReferences',
    'contests',
    'gamblingSimulated',
    'gunsOrOtherWeapons',
    'horrorOrFearThemes',
    'matureOrSuggestiveThemes',
    'medicalOrTreatmentInformation',
    'profanityOrCrudeHumor',
    'sexualContentGraphicAndNudity',
    'sexualContentOrNudity',
    'violenceCartoonOrFantasy',
    'violenceRealistic',
    'violenceRealisticProlongedGraphicOrSadistic',
  ]);
  // Not questions: the Kids category, overrides and local rating numbers stay empty.
  const SKIP = new Set(['kidsAgeBand', 'ageRatingOverride', 'ageRatingOverrideV2', 'koreaAgeRatingOverride', 'gracRatingClassificationNumber', 'developerAgeRatingInfoUrl']);
  const ageAttrs = {};
  for (const k of Object.keys(age.attributes)) {
    if (SKIP.has(k)) continue;
    ageAttrs[k] = ENUMS.has(k) ? 'NONE' : false; // newer questions not listed above are yes/no
  }
  // Apple keeps adding questions: when one turns out to be a level rather than yes/no (or the reverse), retry with the other form.
  for (let attempt = 0; ; attempt++) {
    try {
      await patch(`/v1/ageRatingDeclarations/${age.id}`, { data: { type: 'ageRatingDeclarations', id: age.id, attributes: ageAttrs } });
      break;
    } catch (err) {
      const bad = (err.pointers ?? []).map((p) => p.split('/').pop()).filter((k) => k in ageAttrs);
      if (attempt >= 3 || !bad.length) throw err;
      for (const k of bad) ageAttrs[k] = ageAttrs[k] === false ? 'NONE' : false;
      log('Age rating: retrying', bad.join(', '), 'with the other answer form');
    }
  }
  log('Age rating: no to all', Object.keys(ageAttrs).length, 'questions');

  // Version: number, copyright, manual release.
  await patch(`/v1/appStoreVersions/${version.id}`, {
    data: { type: 'appStoreVersions', id: version.id, attributes: { versionString: listing.version, copyright: listing.copyright, releaseType: 'MANUAL' } },
  });
  log('Version', listing.version, '· manual release');

  // Description, keywords, promo text, URLs, per language; then screenshots.
  const verLocs = await all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`);
  for (const [locale, lang] of Object.entries(listing.locales)) {
    const t = listing.texts[lang];
    const attributes = { description: t.description, keywords: t.keywords, promotionalText: t.promotionalText, supportUrl: t.supportUrl, marketingUrl: t.marketingUrl };
    let loc = verLocs.find((l) => l.attributes.locale === locale);
    if (loc) await patch(`/v1/appStoreVersionLocalizations/${loc.id}`, { data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes } });
    else
      loc = (
        await post('/v1/appStoreVersionLocalizations', {
          data: { type: 'appStoreVersionLocalizations', attributes: { locale, ...attributes }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } },
        })
      ).data;
    log('Version text', locale);
    await screenshots(loc.id, join(here, t.screenshots), locale);
  }

  // Review notes and contact.
  const detail = await get(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`).catch(() => null);
  const reviewAttrs = { ...contact(), notes: listing.reviewNotes, demoAccountRequired: false };
  if (detail?.data) await patch(`/v1/appStoreReviewDetails/${detail.data.id}`, { data: { type: 'appStoreReviewDetails', id: detail.data.id, attributes: reviewAttrs } });
  else await post('/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: reviewAttrs, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } } });
  log('Review notes');

  await price(app);
  await availability(app);
}

/** Replaces the 6.9" iPhone screenshots of one version localization with the files in `dir`, in name order. */
async function screenshots(locId, dir, locale) {
  const type = listing.screenshotDisplayType;
  const sets = await all(`/v1/appStoreVersionLocalizations/${locId}/appScreenshotSets`);
  let set = sets.find((s) => s.attributes.screenshotDisplayType === type);
  if (!set)
    set = (
      await post('/v1/appScreenshotSets', {
        data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: type }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: locId } } } },
      })
    ).data;
  for (const old of await all(`/v1/appScreenshotSets/${set.id}/appScreenshots`)) await del(`/v1/appScreenshots/${old.id}`);

  const files = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
  for (const file of files) {
    const path = join(dir, file);
    const bytes = readFileSync(path);
    const shot = (
      await post('/v1/appScreenshots', {
        data: { type: 'appScreenshots', attributes: { fileName: file, fileSize: statSync(path).size }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } } },
      })
    ).data;
    for (const op of shot.attributes.uploadOperations) {
      const res = await fetch(op.url, {
        method: op.method,
        headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])),
        body: bytes.subarray(op.offset, op.offset + op.length),
      });
      if (!res.ok) throw new Error(`Upload of ${file} failed: ${res.status}`);
    }
    const md5 = createHash('md5').update(bytes).digest('hex');
    await patch(`/v1/appScreenshots/${shot.id}`, { data: { type: 'appScreenshots', id: shot.id, attributes: { uploaded: true, sourceFileChecksum: md5 } } });
  }
  log('Screenshots', locale, files.length);
}

/** Free, everywhere it applies. */
async function price(app) {
  const points = await get(`/v1/apps/${app.id}/appPricePoints?filter[territory]=USA&limit=200`);
  const free = points.data.find((p) => Number(p.attributes.customerPrice) === 0);
  if (!free) throw new Error('No free price point');
  await post('/v1/appPriceSchedules', {
    data: {
      type: 'appPriceSchedules',
      relationships: {
        app: { data: { type: 'apps', id: app.id } },
        baseTerritory: { data: { type: 'territories', id: 'USA' } },
        manualPrices: { data: [{ type: 'appPrices', id: '${price}' }] },
      },
    },
    included: [{ type: 'appPrices', id: '${price}', attributes: { startDate: null }, relationships: { appPricePoint: { data: { type: 'appPricePoints', id: free.id } } } }],
  });
  log('Price: free');
}

/** Every country and region except the excluded ones (a game needs a state licence in mainland China). */
async function availability(app) {
  // Set once: after that, App Store Connect changes countries one by one (done by hand if ever needed).
  const existing = await get(`/v1/apps/${app.id}/appAvailabilityV2`).catch(() => null);
  if (existing?.data) {
    log('Availability: already set');
    return;
  }
  const territories = await all('/v1/territories?limit=200');
  const excluded = new Set(listing.excludedTerritories);
  const included = territories.map((t, k) => ({
    type: 'territoryAvailabilities',
    id: `\${t${k}}`,
    attributes: { available: !excluded.has(t.id) },
    relationships: { territory: { data: { type: 'territories', id: t.id } } },
  }));
  await post('/v2/appAvailabilities', {
    data: {
      type: 'appAvailabilities',
      attributes: { availableInNewTerritories: true },
      relationships: {
        app: { data: { type: 'apps', id: app.id } },
        territoryAvailabilities: { data: included.map((t) => ({ type: t.type, id: t.id })) },
      },
    },
    included,
  });
  log('Availability:', territories.length - excluded.size, 'of', territories.length, 'territories');
}

/**
 * External TestFlight: test information in every language, the review contact,
 * the "What to test" of the build, an external group with a public link, then
 * Beta App Review for the build (latest valid one, or the build number given).
 */
async function beta(buildNumber) {
  const app = await findApp();
  const b = listing.beta;

  // The build: processed, for this version.
  const builds = await all(`/v1/builds?filter[app]=${app.id}&filter[preReleaseVersion.version]=${listing.version}&sort=-uploadedDate&limit=20`);
  const build = builds.find((x) => (buildNumber ? x.attributes.version === String(buildNumber) : x.attributes.processingState === 'VALID'));
  if (!build) throw new Error(`No ${buildNumber ? `build ${buildNumber}` : 'processed build'} of ${listing.version} yet`);
  if (build.attributes.processingState !== 'VALID') throw new Error(`Build ${build.attributes.version} is still ${build.attributes.processingState}: try again in a few minutes`);
  log('Build', build.attributes.version, build.attributes.processingState);
  if (build.attributes.usesNonExemptEncryption == null) {
    await patch(`/v1/builds/${build.id}`, { data: { type: 'builds', id: build.id, attributes: { usesNonExemptEncryption: false } } });
    log('Export compliance: no non-exempt encryption');
  }

  // Test information, per language.
  const appLocs = await all(`/v1/apps/${app.id}/betaAppLocalizations`);
  const buildLocs = await all(`/v1/builds/${build.id}/betaBuildLocalizations`);
  for (const [locale, lang] of Object.entries(listing.locales)) {
    const t = b.texts[lang];
    const attributes = { description: t.description, feedbackEmail: b.feedbackEmail, marketingUrl: listing.texts[lang].marketingUrl, privacyPolicyUrl: listing.texts[lang].privacyPolicyUrl };
    const found = appLocs.find((l) => l.attributes.locale === locale);
    if (found) await patch(`/v1/betaAppLocalizations/${found.id}`, { data: { type: 'betaAppLocalizations', id: found.id, attributes } });
    else await post('/v1/betaAppLocalizations', { data: { type: 'betaAppLocalizations', attributes: { locale, ...attributes }, relationships: { app: { data: { type: 'apps', id: app.id } } } } });
    const bl = buildLocs.find((l) => l.attributes.locale === locale);
    if (bl) await patch(`/v1/betaBuildLocalizations/${bl.id}`, { data: { type: 'betaBuildLocalizations', id: bl.id, attributes: { whatsNew: t.whatToTest } } });
    else await post('/v1/betaBuildLocalizations', { data: { type: 'betaBuildLocalizations', attributes: { locale, whatsNew: t.whatToTest }, relationships: { build: { data: { type: 'builds', id: build.id } } } } });
    log('Test information', locale);
  }

  // Beta App Review contact and notes.
  const detail = await get(`/v1/apps/${app.id}/betaAppReviewDetail`);
  await patch(`/v1/betaAppReviewDetails/${detail.data.id}`, {
    data: { type: 'betaAppReviewDetails', id: detail.data.id, attributes: { ...contact(), demoAccountRequired: false, notes: listing.reviewNotes } },
  });
  log('Beta review contact and notes');

  // External group, with a public link once the build is approved.
  const groups = await all(`/v1/apps/${app.id}/betaGroups`);
  let group = groups.find((g) => g.attributes.name === b.group && !g.attributes.isInternalGroup);
  if (!group) {
    const make = (attributes) => post('/v1/betaGroups', { data: { type: 'betaGroups', attributes: { name: b.group, ...attributes }, relationships: { app: { data: { type: 'apps', id: app.id } } } } });
    group = (await make({ publicLinkEnabled: true, feedbackEnabled: true }).catch(() => make({}))).data;
    log('External group created:', b.group);
  }
  await post(`/v1/betaGroups/${group.id}/relationships/builds`, { data: [{ type: 'builds', id: build.id }] });
  log('Build', build.attributes.version, 'added to', b.group);

  // Beta App Review, once.
  const current = await get(`/v1/builds/${build.id}/betaAppReviewSubmission`).catch(() => null);
  if (current?.data) log('Already submitted:', current.data.attributes.betaReviewState);
  else {
    const sub = await post('/v1/betaAppReviewSubmissions', { data: { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: build.id } } } } });
    log('Submitted for Beta App Review:', sub.data.attributes.betaReviewState);
  }
  const g = (await get(`/v1/betaGroups/${group.id}`)).data.attributes;
  log('Public link', g.publicLinkEnabled ? (g.publicLink ?? '(appears once the build is approved)') : 'off: turn it on in TestFlight once the build is approved');
}

const cmd = process.argv[2];
if (cmd === 'check') await check();
else if (cmd === 'fill') await fill();
else if (cmd === 'beta') await beta(process.argv[3]);
else console.log('Usage: node store/asc.mjs check|fill|beta [build]');
