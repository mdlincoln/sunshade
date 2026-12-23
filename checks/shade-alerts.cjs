// Optional browser recipe; run separately from `node --test`. See README.
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {chromium} = require('playwright');
const Solar = require('../solar.js');
const Config = require('../config.js');

const url = process.env.SUNSHADE_URL || 'http://127.0.0.1:8316/sunshade/';
const setup = {lat:40, lon:0, zone:'UTC', facing:160, distance:1, eye:1, top:1.5, bottom:0, left:5, right:5};
const shared = Config.link(url, setup);
const day = Solar.day('2027-12-21', setup);
const [first, last] = day.intervals;
const gap = (first.end + last.start) / 2;
const pref = 'sunshade-alerts-v1';
const settings = 'sunshade-setup-v1';
const record = 'sunshade-alert-deliveries-v1';
const lock = 'sunshade-opening-alert';
const stateLock = 'sunshade-alert-settings';
const toggle = page => page.locator('#shadeAlertToggle');
const status = page => page.locator('#shadeAlertStatus');
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const checking = (page, text) => page.waitForFunction(t => document.querySelector('#shadeAlertStatus').textContent.includes(t), text);
const consent = (page, enabled) => page.waitForFunction(({key, enabled}) =>
  Boolean(JSON.parse(localStorage.getItem(key))?.enabled) === enabled, {key:pref, enabled});
const savedSetup = (page, key, value) => page.waitForFunction(({settings, key, value}) =>
  JSON.parse(localStorage.getItem(settings))?.[key] === value, {settings, key, value});
const readySetup = page => page.waitForFunction(() => !document.querySelector('#shadeAlertToggle').hidden);
const advance = (page, now) => page.evaluate(ms => { window.now = ms; window.dispatchEvent(new Event('focus')); }, now);
const attempts = page => page.evaluate(() => window.attempts);
const requests = page => page.evaluate(() => window.permissionRequests);
const reset = async page => {
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#resetBtn').click();
  await page.waitForFunction(key => localStorage.getItem(key) === null, settings);
};

async function makePage(context, options = {}) {
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => { throw error; });
  await page.addInitScript(({now, blocked, permission, suppressStorage, registration, display}) => {
    window.now = now;
    Date.now = () => window.now;
    if (suppressStorage) {
      const add = window.addEventListener;
      window.addEventListener = function (name, ...args) {
        if (name !== 'storage') return add.call(this, name, ...args);
      };
    }
    if (blocked) Object.defineProperty(window, 'localStorage', {get() { throw new Error('Storage blocked'); }});
    if (!window.Notification) return;
    window.permissionRequests = 0;
    const requestPermission = Notification.requestPermission.bind(Notification);
    if (permission) Object.defineProperty(Notification, 'permission', {get: () => window.permissionState || 'default'});
    Notification.requestPermission = () => {
      window.permissionRequests++;
      if (permission === 'defer') return new Promise(resolve => { window.resolvePermission = resolve; });
      if (!permission) return requestPermission();
      window.permissionState = permission;
      return Promise.resolve(permission);
    };
    if (!window.ServiceWorkerRegistration) return;
    window.attempts = 0;
    const show = ServiceWorkerRegistration.prototype.showNotification;
    ServiceWorkerRegistration.prototype.showNotification = function (...args) {
      window.attempts++;
      if (window.failDisplay) return Promise.reject(new Error('Display failed'));
      if (display !== 'fake') return show.apply(this, args);
      return Promise.resolve();
    };
    if (!navigator.serviceWorker) return;
    window.registrations = 0;
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (...args) => {
      window.registrations++;
      if (registration === 'reject' && window.registrations === 1) return Promise.reject(new Error('Registration failed'));
      if (registration === 'hold' || registration === 'timeout' && window.registrations === 1) {
        return new Promise((resolve, reject) => {
          window.resolveRegistration = () => register(...args).then(resolve, reject);
          window.rejectRegistration = () => reject(new Error('Deferred registration failed'));
        });
      }
      return register(...args);
    };
  }, {now:gap, ...options});
  return page;
}

async function permissionAndPreference(browser) {
  const context = await browser.newContext({permissions:['notifications']});
  try {
    const page = await makePage(context);
    await page.goto(url);
    assert.equal(await toggle(page).isVisible(), false);
    assert.equal(await requests(page), 0);
    await page.goto(shared);
    assert.equal(await toggle(page).textContent(), 'Enable shade alerts');
    assert.notEqual((await read(page, pref))?.enabled, true);
    assert.equal(await requests(page), 0);
    await toggle(page).click();
    await checking(page, 'Today’s shade alert');
    assert.equal(await requests(page), 1);
    assert.equal((await read(page, pref)).enabled, true);
    await page.reload();
    await checking(page, 'Today’s shade alert');
    assert.equal(await requests(page), 0);
    await toggle(page).click();
    await consent(page, false);
    await page.reload();
    assert.equal(await toggle(page).textContent(), 'Enable shade alerts');
    assert.notEqual((await read(page, pref))?.enabled, true);
    await reset(page);
    assert.equal(await read(page, settings), null);
    assert.ok((await read(page, pref)).revision);
    assert.equal(await toggle(page).isVisible(), false);
  } finally { await context.close(); }

  for (const [permission, expected] of [['default', 'Permission was not granted'], ['denied', 'site settings']]) {
    const context = await browser.newContext();
    try {
      const page = await makePage(context, {permission});
      await page.goto(shared);
      assert.equal(await requests(page), 0);
      assert.equal(await toggle(page).textContent(), 'Enable shade alerts');
      await toggle(page).click();
      await checking(page, expected);
      assert.notEqual((await read(page, pref))?.enabled, true);
      assert.match(await page.locator('#advice').textContent(), /^Open at /);
    } finally { await context.close(); }
  }

  const fallback = await browser.newContext({permissions:['notifications']});
  try {
    const page = await makePage(fallback, {blocked:true, display:'fake'});
    await page.goto(shared);
    await checking(page, 'won’t persist');
    await toggle(page).click();
    await checking(page, 'Today’s shade alert');
    await advance(page, day.clear);
    await page.waitForFunction(() => window.attempts === 1);
    await advance(page, day.clear + 10000);
    assert.equal(await attempts(page), 1);
    await page.goto(shared);
    assert.equal(await toggle(page).textContent(), 'Enable shade alerts');
  } finally { await fallback.close(); }
}

async function realClockFinalOpening(browser) {
  const context = await browser.newContext({permissions:['notifications'], viewport:{width:390, height:844}});
  try {
    const page = await makePage(context);
    const network = [];
    context.on('request', request => network.push(request.url()));
    await page.goto(url);
    // Configure with manual coordinates, not address search.
    await page.locator('#address').click();
    await page.locator('#query').fill('40, 0');
    await page.locator('#query').press('Enter');
    await page.locator('#zone').selectOption('UTC');
    await page.getByRole('button', {name:'Apply location'}).click();
    for (const key of ['facing','distance','eye','top','bottom','left','right']) await page.locator('#' + key).fill(String(setup[key]));
    await readySetup(page);
    assert.equal(await toggle(page).textContent(), 'Enable shade alerts');
    await page.locator('#help').focus();
    await page.keyboard.press('Tab');
    assert.equal(await toggle(page).evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'), true);
    assert.equal(await toggle(page).getAttribute('aria-describedby'), 'shadeAlertHelp shadeAlertStatus');
    await page.keyboard.press('Enter');
    await checking(page, 'Today’s shade alert');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true);
    await page.locator('#next').click();
    await page.locator('#date').focus();
    const selected = await page.locator('#date').inputValue();
    assert.notEqual(selected, day.date);
    assert.ok(last.end < day.clear);
    await advance(page, last.end);
    await advance(page, day.clear - 1);
    assert.equal(await attempts(page), 0);
    await advance(page, day.clear);
    await checking(page, 'No more shade alerts today');
    const result = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration(location.href);
      const notifications = await reg.getNotifications();
      return {scope:reg.scope, entries:notifications.map(({title, body, tag}) => ({title, body, tag}))};
    });
    assert.equal(result.scope, new URL('./', url).href);
    assert.equal(result.entries.length, 1);
    assert.equal(result.entries[0].title, 'You can open the shades');
    assert.equal(result.entries[0].body, 'Direct sun has passed for your seat today.');
    assert.match(result.entries[0].tag, /^sunshade-opening-/);
    assert.equal(await page.locator('#date').inputValue(), selected);
    await advance(page, day.clear + 10000);
    assert.equal(await attempts(page), 1);
    assert.ok(network.every(request => new URL(request).origin === new URL(url).origin), network.join('\n'));
  } finally { await context.close(); }
}

async function races(browser) {
  for (const change of ['none','disable','replace','reset','identical','invalid','restored','tomorrow']) {
    const context = await browser.newContext({permissions:['notifications']});
    try {
      const a = await makePage(context, {display:'fake', suppressStorage: true});
      await a.goto(shared);
      await toggle(a).click();
      await checking(a, 'Today’s shade alert');
      const b = await makePage(context, {display:'fake'});
      await b.goto(url);
      await checking(b, 'Today’s shade alert');
      await b.evaluate(name => new Promise(held => {
        navigator.locks.request(name, () => new Promise(release => { window.releaseLock = release; held(); }));
      }), lock);
      await advance(a, day.clear + 1000);
      await a.waitForFunction(async name => (await navigator.locks.query()).pending.some(l => l.name === name), lock);
      const revision = (await read(b, pref)).revision;
      if (change === 'none') {
        await advance(b, day.clear);
        await b.waitForFunction(async name => (await navigator.locks.query()).pending.filter(l => l.name === name).length === 2, lock);
      }
      if (change === 'disable') {
        await toggle(b).click();
        await consent(b, false);
      }
      if (change === 'replace') {
        await b.locator('#facing').fill('164');
        await savedSetup(b, 'facing', 164);
      }
      if (change === 'reset' || change === 'identical') await reset(b);
      if (change === 'identical') {
        // Same values and opt-in again, but deliberately after the opening.
        const c = await makePage(context, {now:day.clear + 1000, display:'fake'});
        await c.goto(shared);
        await toggle(c).click();
        await checking(c, 'No more shade alerts today');
        assert.equal((await read(c, pref)).enabled, true);
        assert.notEqual((await read(c, pref)).revision, revision);
        assert.equal(await attempts(c), 0);
      }
      if (change === 'invalid' || change === 'restored') {
        await a.locator('#top').fill('0');
        await checking(a, 'Complete the window setup');
        assert.equal((await read(b, settings)).top, setup.top);
        assert.equal((await read(b, pref)).revision, revision);
        if (change === 'restored') await a.locator('#top').fill(String(setup.top));
      }
      if (change === 'tomorrow') await advance(a, day.end + 1000);
      await b.evaluate(() => window.releaseLock());
      await a.waitForFunction(async name => {
        const state = await navigator.locks.query();
        return [...state.pending, ...state.held].every(l => l.name !== name);
      }, lock);
      const expected = change === 'none' ? 1 : 0;
      assert.equal(await attempts(a) + await attempts(b), expected, change);
      assert.equal((await read(a, record))?.length ?? 0, expected, change);
      if (change === 'none') {
        const late = await makePage(context, {now:day.clear + 5000, display:'fake'});
        await late.goto(url);
        await checking(late, 'No more shade alerts today');
        assert.equal(await attempts(late), 0);
      }
      if (change === 'tomorrow') await checking(a, 'Today’s shade alert');
    } finally { await context.close(); }
  }
}

async function recovery(browser) {
  for (const mode of ['failure','reject','timeout','hold','local-disable','remote-reset','remote-replace']) {
    const deferredPermission = ['local-disable','remote-reset','remote-replace'].includes(mode);
    const context = await browser.newContext({permissions:deferredPermission ? [] : ['notifications']});
    try {
      const page = await makePage(context, {permission:deferredPermission ? 'defer' : null,
        registration:mode, display:'fake', suppressStorage:true});
      await page.goto(shared);
      if (deferredPermission) {
        await toggle(page).click();
        await checking(page, 'Waiting for browser');
        if (mode === 'local-disable') await toggle(page).click();
        else {
          const other = await makePage(context);
          await other.goto(url);
          if (mode === 'remote-reset') await reset(other);
          else {
            await other.locator('#facing').fill('164');
            await savedSetup(other, 'facing', 164);
          }
        }
        await page.evaluate(() => { window.permissionState = 'granted'; window.resolvePermission('granted'); });
        await page.waitForFunction(() => !document.querySelector('#shadeAlertStatus').textContent.includes('Waiting for browser'));
        assert.notEqual((await read(page, pref))?.enabled, true);
        assert.equal(await page.evaluate(() => window.registrations), 0);
        continue;
      }
      if (mode === 'failure') await page.evaluate(() => { window.failDisplay = true; });
      await toggle(page).click();
      if (mode === 'hold') {
        await checking(page, 'Getting shade alerts ready');
        await page.waitForFunction(() => window.resolveRegistration);
        await reset(page);
        await advance(page, day.clear);
        await page.evaluate(() => window.resolveRegistration());
        assert.notEqual((await read(page, pref))?.enabled, true);
        assert.equal(await attempts(page), 0);
        continue;
      }
      if (mode === 'failure') await checking(page, 'Today’s shade alert');
      else await page.waitForFunction(() => document.querySelector('#shadeAlertStatus').textContent.includes('Could not start shade alerts'), null, {timeout:15000});
      await advance(page, day.clear + 10000);
      if (mode === 'failure') await checking(page, 'Could not show the shade alert');
      const failedAttempts = mode === 'failure' ? 1 : 0;
      assert.equal(await attempts(page), failedAttempts);
      await advance(page, day.clear + 20000);
      assert.equal(await attempts(page), failedAttempts);
      assert.equal(await read(page, record), null);
      await page.evaluate(() => { window.failDisplay = false; });
      await page.locator('#shadeAlertRetry').click();
      await checking(page, 'No more shade alerts today');
      assert.equal(await attempts(page), failedAttempts + 1);
    } finally { await context.close(); }
  }
}

async function reviewRegressions(browser) {
  const context = await browser.newContext({permissions:['notifications']});
  try {
    const a = await makePage(context, {display:'fake'});
    await a.goto(shared);
    await toggle(a).click();
    await checking(a, 'Today’s shade alert');
    const b = await makePage(context, {display:'fake'});
    await b.goto(url);
    await checking(b, 'Today’s shade alert');

    // Queue a setup write and an opt-out behind the same lock. The setup
    // write must not write consent, even if it commits after the opt-out.
    await a.evaluate(name => new Promise(held => {
      navigator.locks.request(name, () => new Promise(release => { window.releaseSettings = release; held(); }));
    }), stateLock);
    await toggle(b).click();
    await a.locator('#facing').fill('164');
    await a.evaluate(() => window.releaseSettings());
    await savedSetup(a, 'facing', 164);
    await consent(a, false);
    await advance(a, day.clear);
    assert.equal(await attempts(a), 0);

    await advance(a, gap);
    await toggle(a).click();
    await checking(a, 'Today’s shade alert');
    await a.evaluate(key => {
      const setItem = Storage.prototype.setItem;
      window.blockPreferenceWrite = true;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.blockPreferenceWrite) throw new DOMException('Test quota', 'QuotaExceededError');
        setItem.call(this, name, value);
      };
    }, pref);
    await toggle(a).click();
    await checking(a, 'Alerts stopped in this tab, but the change wasn’t saved');
    assert.equal((await read(a, pref)).enabled, true);
    await advance(a, day.clear);
    assert.equal(await attempts(a), 0);
    await a.evaluate(() => { window.blockPreferenceWrite = false; });
    await toggle(a).click();
    await consent(a, false);

    await advance(a, gap);
    await toggle(a).click();
    await checking(a, 'Today’s shade alert');
    await a.locator('#top').fill('0');
    await checking(a, 'Complete the window setup');
    await toggle(a).focus();
    await a.keyboard.press('Space');
    await consent(a, false);
    await a.waitForFunction(() => document.activeElement.id === 'nextStep');
  } finally { await context.close(); }

  const stale = await browser.newContext({permissions:['notifications']});
  try {
    const a = await makePage(stale, {suppressStorage:true, registration:'timeout'});
    await a.goto(shared);
    await toggle(a).click();
    await checking(a, 'Getting shade alerts ready');
    await a.waitForFunction(() => window.rejectRegistration);
    const b = await makePage(stale);
    await b.goto(url);
    await b.locator('#facing').fill('164');
    await savedSetup(b, 'facing', 164);
    await b.locator('#facing').fill('160');
    await savedSetup(b, 'facing', 160);
    await a.evaluate(() => window.rejectRegistration());
    await checking(a, 'Today’s shade alert');
    assert.equal(await a.evaluate(() => window.registrations), 2);
  } finally { await stale.close(); }
}

async function fileFallback(browser) {
  const context = await browser.newContext();
  try {
    const page = await makePage(context);
    const file = Config.link(pathToFileURL(resolve(__dirname, '../index.html')).href, setup);
    await page.goto(file);
    await checking(page, 'need HTTPS or localhost');
    assert.equal(await toggle(page).isVisible(), false);
    assert.match(await page.locator('#advice').textContent(), /^Open at/);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({channel:'chromium'});
  try {
    for (const check of [permissionAndPreference, realClockFinalOpening, races, recovery, reviewRegressions, fileFallback]) {
      await check(browser);
      console.log('PASS', check.name);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
