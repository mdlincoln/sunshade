// Classic script: shade timing still works when opened directly from a file.
const ShadeAlerts = (() => {
  'use strict';
  const preferenceKey = 'sunshade-alerts-v1';
  const deliveriesKey = 'sunshade-alert-deliveries-v1';
  const deliveryLock = 'sunshade-opening-alert';
  const stateLock = 'sunshade-alert-settings';
  const title = 'You can open the shades';
  const body = 'Direct sun has passed for your seat today.';
  const parse = text => {
    try { return JSON.parse(text); }
    catch { return null; }
  };
  const setupIdentity = values => {
    try { return JSON.stringify(Config.validate(values)); }
    catch { return null; }
  };
  const newRevision = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

  function openingForDay(day, now) {
    return day.intervals.length && day.clear < day.end && now < day.clear ? day.clear : null;
  }

  function due(arm, now, localDate, generation) {
    return Boolean(arm && arm.generation === generation && arm.date === localDate && now >= arm.at);
  }

  function activeRegistration() {
    return new Promise((resolve, reject) => {
      let poll, finished = false;
      const timeout = setTimeout(() => finish(reject, Error('Shade alert worker did not activate.')), 10000);
      function finish(settle, value) {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        clearInterval(poll);
        settle(value);
      }
      Promise.resolve().then(() => navigator.serviceWorker.register('./shade-alert-worker.js')).then(reg => {
        if (finished) return;
        // Check this registration, not the page's controller, so existing
        // tabs can use the worker without reloading.
        if (reg.active?.state === 'activated') finish(resolve, reg);
        else poll = setInterval(() => {
          if (reg.active?.state === 'activated') finish(resolve, reg);
        }, 100);
      }, error => finish(reject, error));
    });
  }

  function create({settingsKey, panel, toggle, retry, status, setupAction}) {
    const secure = window.isSecureContext && ['http:', 'https:'].includes(location.protocol);
    const supported = secure && typeof window.Notification?.requestPermission === 'function' &&
      typeof navigator.serviceWorker?.register === 'function' &&
      typeof window.ServiceWorkerRegistration?.prototype.showNotification === 'function';
    const permission = () => supported ? Notification.permission : null;
    const locks = supported ? navigator.locks : null;
    const withLock = (name, action) => locks ? locks.request(name, action) : action();
    let saved, lastSavedOptIn = false, tabConsent = null, optedIn = false, revision = null;
    let turningOff = false, failedOff = false, setupSaveFailed = false;
    let setup = null, setupKey = null, matchesSaved = true, generation = 0;
    let day = null, prompt = null, promptNote = '', failure = '';
    let starting = null, registration = null, delivering = false;
    let localDelivery = null;

    function storage(operation) {
      try { return operation(localStorage); }
      catch { return undefined; }
    }

    function readSaved() {
      return storage(store => {
        const values = parse(store.getItem(settingsKey));
        const preference = parse(store.getItem(preferenceKey));
        return {key: setupIdentity(values), enabled: preference?.enabled === true,
          revision: JSON.stringify([values?.alertRevision ?? null, preference?.revision ?? null])};
      });
    }

    function writePreference(enabled) {
      return storage(store => {
        store.setItem(preferenceKey, JSON.stringify({enabled, revision: newRevision()}));
        return true;
      }) === true;
    }

    function invalidate() {
      ++generation;
      day = null;
      prompt = null;
      promptNote = '';
      starting = null;
      failure = '';
    }

    function syncSaved(current = readSaved()) {
      saved = current;
      if (saved) {
        lastSavedOptIn = saved.enabled;
        if (!saved.enabled) failedOff = false;
      }
      const nextRevision = saved?.revision ?? null;
      if (tabConsent && tabConsent.revision !== nextRevision) tabConsent = null;
      const enabled = !turningOff && !failedOff && (Boolean(tabConsent) || saved?.enabled === true);
      const matches = !saved || saved.key === setupKey || Boolean(tabConsent);
      if (optedIn !== enabled || revision !== nextRevision || matchesSaved !== matches) invalidate();
      optedIn = enabled;
      revision = nextRevision;
      matchesSaved = matches;
    }

    async function setSetup(snapshot, label, save = true) {
      const key = setupIdentity(snapshot);
      if (setupKey !== key) invalidate();
      setup = snapshot;
      setupKey = key;
      tick();
      if (!snapshot) return false;
      // Restoring a saved setup must not write back a stale startup snapshot.
      if (!save) return saved?.key === key;
      let stored = false;
      try {
        stored = await withLock(stateLock, () => storage(store => {
          const previousText = store.getItem(settingsKey);
          const previous = parse(previousText);
          // Commit the revision and setup together. A setup edit must never
          // copy or write consent; otherwise it could undo another tab's opt-out.
          const alertRevision = setupIdentity(previous) === key ? previous?.alertRevision : newRevision();
          const text = JSON.stringify({...snapshot, label, alertRevision});
          if (previousText !== text) store.setItem(settingsKey, text);
          return true;
        })) === true;
      } catch { /* Could not acquire the settings lock. */ }
      if (setup === snapshot) setupSaveFailed = !stored;
      tick();
      return stored;
    }

    async function turnOff({clearSetup = false} = {}) {
      invalidate();
      tabConsent = null;
      turningOff = true;
      failedOff = false;
      if (clearSetup) setup = setupKey = null;
      tick();
      let cleared = !clearSetup;
      try {
        await withLock(stateLock, () => {
          const wasEnabled = readSaved()?.enabled ?? lastSavedOptIn;
          const written = writePreference(false);
          failedOff = !written && wasEnabled;
          if (clearSetup) cleared = storage(store => { store.removeItem(settingsKey); return true; }) === true;
        });
      } catch { failedOff = lastSavedOptIn; }
      turningOff = false;
      tick();
      return cleared;
    }

    async function enable() {
      tick();
      if (!supported || !setup || (!matchesSaved && !setupSaveFailed) || optedIn || prompt ||
          turningOff || failedOff || permission() === 'denied') return;
      const request = {generation, revision, key: setupKey};
      prompt = request;
      let result, rejected = false;
      try {
        // Invoke during the click's user activation, before the first await.
        result = await Notification.requestPermission();
      } catch { rejected = true; }
      const commit = () => {
        syncSaved();
        if (prompt !== request || generation !== request.generation || setupKey !== request.key ||
            revision !== request.revision || (!matchesSaved && !setupSaveFailed) || optedIn) return;
        prompt = null;
        if (result === 'granted' && permission() === 'granted') {
          if (!matchesSaved || !writePreference(true)) tabConsent = {revision};
        } else promptNote = rejected ? 'Could not ask for notification permission. Try enabling alerts again.' :
          result === 'default' ? 'Permission was not granted. Enable shade alerts to ask again.' : '';
      };
      try { await withLock(stateLock, commit); }
      catch {
        if (prompt === request) {
          prompt = null;
          promptNote = 'Could not save the alert preference. Try enabling alerts again.';
        }
      }
      tick();
    }

    function startWorker() {
      const attempt = {};
      starting = attempt;
      const settle = (reg, message) => {
        syncSaved();
        if (starting === attempt) {
          starting = null;
          registration = reg;
          failure = message;
        }
        tick();
      };
      activeRegistration().then(reg => settle(reg, ''), () => settle(null, 'Could not start shade alerts. Try again.'));
    }

    function readDeliveries(date) {
      const oldest = Solar.isoDay(date, -3);
      return storage(store => {
        const entries = parse(store.getItem(deliveriesKey));
        return Array.isArray(entries) ? entries.filter(entry =>
          typeof entry?.key === 'string' && typeof entry.date === 'string' && entry.date >= oldest
        ).slice(-32) : [];
      }) ?? [];
    }

    async function deliver(arm, reg) {
      delivering = true;
      try {
        const {date} = arm;
        // Keep old coordinates and dimensions out of the delivery record and tag.
        const key = arm.tabOnly ? null : Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
          new TextEncoder().encode(arm.key))), byte => byte.toString(16).padStart(2, '0')).join('');
        const submit = async () => {
          const entries = key ? readDeliveries(date) : [];
          let submission;
          await withLock(stateLock, () => {
            syncSaved();
            const now = Date.now();
            if (day?.arm !== arm || !optedIn || !setup || !matchesSaved || setupKey !== arm.key ||
                permission() !== 'granted' || revision !== arm.revision ||
                !due(arm, now, Solar.local(now, setup.zone).date, generation)) return;
            if ((localDelivery?.key === arm.key && localDelivery.date === date) ||
                (key && entries.some(entry => entry.key === key && entry.date === date))) {
              day.arm = null;
              return;
            }
            // Keep settings serialized through submission, but do not delay
            // opt-out while the browser resolves the notification promise.
            const tag = `sunshade-opening-${date}${key ? '-' + key : ''}`;
            submission = reg.showNotification(title, {body, tag});
            // Handle a rejection even if the settings lock has not released yet.
            submission.catch(() => {});
          });
          if (!submission) return;
          await submission;
          localDelivery = {key: arm.key, date};
          if (day?.arm === arm) day.arm = null;
          if (key) storage(store => store.setItem(deliveriesKey,
            JSON.stringify([...readDeliveries(date), {key, date}].slice(-32))));
        };
        // The worker is already active. Serialize submissions and records
        // without holding up setup edits or changes to consent.
        if (key) await withLock(deliveryLock, submit);
        else await submit();
      } catch {
        syncSaved();
        if (day?.arm === arm) failure = 'Could not show the shade alert. Try again.';
      } finally {
        delivering = false;
        tick();
      }
    }

    function render() {
      const focused = document.activeElement;
      panel.hidden = !setup && !optedIn && !turningOff && !failedOff;
      const canEnable = supported && setup && (matchesSaved || setupSaveFailed) && permission() !== 'denied';
      toggle.hidden = !optedIn && !prompt && !turningOff && !failedOff && !canEnable;
      if (turningOff) toggle.setAttribute('aria-disabled', 'true');
      else toggle.removeAttribute('aria-disabled');
      toggle.textContent = failedOff ? 'Retry turning off shade alerts' :
        optedIn || prompt || turningOff ? 'Turn off shade alerts' : 'Enable shade alerts';
      retry.hidden = !(failure && optedIn && canEnable && permission() === 'granted');
      let text = '';
      if (turningOff) text = 'Turning off shade alerts…';
      else if (failedOff) text = 'Alerts stopped in this tab, but the change wasn’t saved. Try again, or block notifications in your browser’s site settings to stop them in all tabs.';
      else if (!secure) text = 'Shade alerts need HTTPS or localhost. Shade timing still works here.';
      else if (!supported) text = 'Shade alerts aren’t available in this browser. Shade timing still works.';
      else if (!setup) text = 'Alerts paused. Complete the window setup to resume.';
      else if (!matchesSaved) text = setupSaveFailed ? 'Alerts paused. This window setup couldn’t be saved.' :
        'The saved setup changed in another tab. Reload to use it for alerts.';
      else if (permission() === 'denied') text = 'Notifications are blocked. Allow them in your browser’s site settings to use alerts.';
      else if (prompt) text = 'Waiting for browser notification permission.';
      else if (!optedIn) text = promptNote;
      else if (permission() !== 'granted') text = 'Alerts paused. Allow notifications in your browser’s site settings to resume.';
      else if (failure) text = failure;
      else if (starting) text = 'Getting shade alerts ready…';
      else if (day?.arm) {
        const {time, abbr} = Solar.local(day.arm.at, setup.zone);
        const [hour, minute] = time.split(':');
        text = `Today’s shade alert: ${+hour % 12 || 12}:${minute} ${+hour < 12 ? 'AM' : 'PM'} ${abbr}.`;
      } else text = day?.hasOpening ? 'No more shade alerts today.' : 'No shade opening to alert you about today.';
      if ((!saved || tabConsent) && supported && !failedOff && !turningOff)
        text += (text ? ' ' : '') + 'Browser storage is unavailable. Your alert preference won’t persist.';
      if (status.textContent !== text) status.textContent = text;
      if (focused !== toggle && focused !== retry) return;
      if (panel.hidden) setupAction.focus();
      else if (focused === toggle && toggle.hidden) status.focus();
      else if (focused === retry && retry.hidden) (toggle.hidden ? status : toggle).focus();
    }

    function tick() {
      syncSaved();
      if (optedIn && supported && setup && matchesSaved && permission() === 'granted') {
        const now = Date.now();
        const date = Solar.local(now, setup.zone).date;
        if (day?.date !== date) {
          const solarDay = Solar.day(date, setup);
          const opening = openingForDay(solarDay, now);
          day = {date, hasOpening: solarDay.intervals.length > 0 && solarDay.clear < solarDay.end,
            arm: opening === null ? null : {at: opening, date, generation, key: setupKey, revision, tabOnly: Boolean(tabConsent)}};
        }
        if (!registration && !starting && !failure) startWorker();
        if (registration && !failure && !delivering && due(day.arm, now, date, generation)) deliver(day.arm, registration);
      } else day = null;
      render();
    }

    toggle.addEventListener('click', () => {
      if (turningOff) return;
      if (optedIn || prompt || failedOff) turnOff();
      else {
        enable();
        render();
      }
    });
    retry.addEventListener('click', () => {
      failure = '';
      registration = null;
      tick();
    });
    window.addEventListener('storage', event => {
      if ([null, preferenceKey, settingsKey].includes(event.key)) tick();
    });
    return {setSetup, reset: () => turnOff({clearSetup:true}), tick};
  }

  return {create, openingForDay, due};
})();
if (typeof module !== 'undefined') module.exports = ShadeAlerts;
