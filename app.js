(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {measures} = Config;
  let placeLabel = '';
  const settingsKey = 'sunshade-setup-v1';
  const alerts = ShadeAlerts.create({settingsKey, panel: $('shadeAlerts'), toggle: $('shadeAlertToggle'),
    retry: $('shadeAlertRetry'), status: $('shadeAlertStatus'), setupAction: $('nextStep')});
  let p = {}, live = true, selected = Date.now();
  let data, comparison = [];
  const seasons = [['03-20','Mar 20','#305cb0'],['06-21','Jun 21','#007869'],['12-21','Dec 21','#804da6']];
  const fmtDate = new Intl.DateTimeFormat('en-US', {
    timeZone:'UTC', weekday:'short', month:'short', day:'numeric', year:'numeric'
  });
  const loc = ms => Solar.local(ms, p.zone);
  const clock = ms => {
    const [hour, minute] = loc(ms).time.split(':');
    return (+hour % 12 || 12) + ':' + minute + (+hour < 12 ? ' AM' : ' PM');
  };
  const formatDay = date => fmtDate.format(new Date(date+'T00:00Z'));
  const pad = value => String(value).padStart(2,'0');

  for (const [key,label,min,max] of measures) {
    const unit = key === 'facing' ? '°' : 'in';
    $(key === 'facing' ? 'bearingField' : 'fields').insertAdjacentHTML('beforeend', `
      <div class="setting">
        <div class="row"><label for="${key}">${label}</label>
          <div class="value"><input id="${key}" type="number" step="any" min="${min}" ${max === undefined ? '' : 'max="'+max+'"'} required aria-describedby="${key}Unit"><span id="${key}Unit">${unit}</span></div>
        </div>
        <input id="${key}Range" type="range" min="${min}" ${max === undefined ? '' : 'max="'+max+'"'} step="0.1" aria-label="${label} in ${unit === '°' ? 'degrees' : 'inches'}">
      </div>`);
    const field = $(key), range = $(key+'Range');
    range.addEventListener('input', event => {
      field.value = range.value;
      apply(event);
    });
    field.addEventListener('input', apply);
  }
  function populate() {
    for (const [key] of measures) $(key).value = p[key] ?? '';
  }

  function showSetup(missing, error) {
    const ready = !missing && !error;
    $('begin').hidden = ready;
    $('status').hidden = !ready;
    for (const el of document.querySelectorAll('.picker, figcaption, .timeline, .readings')) el.hidden = !ready;
    $('share').lastChild.textContent = ready ? 'Share setup' : 'Load setup';
    $('error').textContent = error;
    $('error').hidden = !error;
    if (ready) return;
    data = null;
    $('seasonKey').hidden = true;
    $('plot').replaceChildren();
    $('advice').textContent = 'Set up your window';
    $('detail').textContent = error || 'Choose a location and enter the measurements from your seat.';
    $('storage').textContent = 'Enter dimensions in inches. Facing is measured clockwise from true north.';
    $('nextStep').textContent = !p.zone ? 'Choose location' : 'Enter ' + (missing?.[1] ?? 'measurements').toLowerCase();
    $('nextStep').onclick = () => {
      if (!p.zone) return $('editPlace').click();
      const target = missing ? $(missing[0]) : $('error');
      target.scrollIntoView({block:'center'});
      target.focus();
    };
  }

  function apply(event, save = true) {
    $('notice').hidden = true;
    const values = {...p};
    for (const [key,,min,max] of measures) {
      const field = $(key), slider = $(key+'Range');
      const n = field.valueAsNumber;
      values[key] = n;
      // Base each length slider on the entered value. Never create a dimension
      // from a range input's automatic midpoint, including during reset.
      slider.hidden = !field.validity.valid || !Number.isFinite(n) || (!max && n <= 0);
      if (slider.hidden) continue;
      if (!max && event?.target !== slider) slider.max = n * 2;
      slider.value = n;
      const frac = (slider.valueAsNumber - min) / (+slider.max - min);
      slider.style.setProperty('--fill', 100 * frac + '%');
    }
    const label = p.zone ? placeLabel || p.lat.toFixed(4) + '°, ' + p.lon.toFixed(4) + '°' : 'Choose location';
    $('address').querySelector('span').textContent = label;
    $('address').setAttribute('aria-label',p.zone ? 'Change location, ' + label : label);
    $('placeDetails').textContent = p.zone?.replaceAll('_',' ') || 'Address or coordinates';
    const bearing = $('facing').validity.valid;
    $('needle').style.display = bearing ? '' : 'none';
    $('direction').textContent = bearing ? Config.direction(values.facing) : 'Set bearing';
    if (bearing) {
      $('needle').setAttribute('transform','rotate('+values.facing+' 40 40)');
      $('facingRange').setAttribute('aria-valuetext',values.facing + ' degrees, ' + Config.direction(values.facing));
    }
    const missing = measures.find(([key]) => !Number.isFinite(values[key]));
    let error = '';
    if (!missing && p.zone) {
      try { p = Config.validate(values); }
      catch (e) { error = e.message; }
    }
    showSetup(missing || !p.zone, error);
    if (missing || !p.zone || error) {
      alerts.setSetup(null);
      return;
    }
    const applied = p;
    const saving = alerts.setSetup({...p}, placeLabel, save).then(saved => {
      if (p === applied && $('begin').hidden) {
        $('storage').textContent = saved ? 'Setup saved in this browser' : 'Storage unavailable. Copy a link to keep your setup.';
      }
      return saved;
    });
    update(true);
    return saving;
  }

  setupLocation(() => ({...p,label:placeLabel}), (place,label) => {
    if (!live && p.zone && p.zone !== place.zone) {
      const wall = loc(selected);
      selected = Solar.instant(wall.date,wall.time,place.zone);
    }
    p = {...p,...place};
    placeLabel = label;
    apply();
  });

  function pointCompass(event) {
    const rect = $('compass').getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width/2;
    const y = event.clientY - rect.top - rect.height/2;
    if (Math.hypot(x,y) < 5) return;
    $('facing').value = Math.round(Math.atan2(x,-y)*180/Math.PI + 360) % 360;
    apply();
  }
  $('compass').onpointerdown = event => {
    $('compass').setPointerCapture(event.pointerId);
    pointCompass(event);
  };
  $('compass').onpointermove = event => {
    if ($('compass').hasPointerCapture(event.pointerId)) pointCompass(event);
  };

  function setupDay(date) {
    data = Solar.day(date, p);
    const span = data.end - data.start;
    $('scrub').max = span/60000 - 1;
    $('bands').innerHTML = data.intervals.map(i => `<i style="left:${100*(i.start-data.start)/span}%;width:${100*(i.end-i.start)/span}%"></i>`).join('');
    $('ticks').innerHTML = Array.from({length:7}, (_,i) => {
      const hour = i * 4;
      const t = i === 6 ? data.end : Solar.instant(date, pad(hour)+':00', p.zone);
      return `<span style="left:${100*(t-data.start)/span}%">${hour%12 || 12} ${hour%24<12?'AM':'PM'}</span>`;
    }).join('');
    comparison = [];
    if ($('compare').checked) {
      comparison = seasons.map(([suffix,label,color]) => ({
        day: Solar.day(date.slice(0,4)+'-'+suffix, p), label, color
      }));
    }
    $('seasonKey').hidden = !comparison.length;
    $('seasonKey').innerHTML = comparison.map(({day,label,color}) =>
      `<span><i style="border-color:${color}"></i>${label} · ${!day.intervals.length ? 'No direct sun' : day.clear >= day.end ? 'Keep down' : 'Open ' + clock(day.clear)}</span>`).join('');
  }

  function update(force = false) {
    if (!$('begin').hidden) return;
    if (live) selected = Date.now();
    const value = loc(selected);
    if (force || data?.date !== value.date) setupDay(value.date);
    if ($('date').value !== value.date) $('date').value = value.date;
    $('dateText').textContent = formatDay(value.date);
    $('prev').disabled = value.date <= $('date').min;
    $('next').disabled = value.date >= $('date').max;
    if ($('time').value !== value.time) $('time').value = value.time;
    $('abbr').textContent = value.abbr;
    $('now').classList.toggle('live',live);
    $('now').lastElementChild.textContent = live ? 'Live' : 'Now';
    $('now').setAttribute('aria-label', live ? 'Following the current time' : 'Return to current time');
    $('scrub').value = Math.floor((selected-data.start)/60000);
    $('scrub').setAttribute('aria-valuetext', clock(selected)+' '+value.abbr);
    const sun = Solar.position(selected, p);
    const point = Solar.project(sun,p);
    const last = data.intervals.at(-1);
    const clearAtEnd = data.clear >= data.end;
    const clear = selected >= data.clear;
    $('advice').textContent = !last ? 'Open all day' :
      clear ? 'Open from ' + clock(data.clear) :
      clearAtEnd ? 'Keep shades down' : 'Open at ' + clock(data.clear);
    $('status').classList.toggle('direct',point.exposed);
    $('status').querySelector('use').setAttribute('href',point.exposed ? '#sun' : '#check');
    $('status').querySelector('span').textContent = point.exposed ? 'Direct sun' : 'No direct sun';
    const edge = last && !['midnight','horizon'].includes(last.edge) ? ' at the '+last.edge+' edge' : '';
    const timeList = data.intervals.map(i => {
      const until = Math.ceil(i.end/60000)*60000;
      return clock(i.start)+'–'+(until >= data.end ? 'midnight' : clock(until));
    }).join(', ');
    $('detail').textContent = !last ? 'The sun misses your seated eye position all day.' :
      'Direct sunlight ' + timeList + (edge ? ' · Exits' + edge : '');
    $('pathLabel').textContent = last ? 'Sun path · '+formatDay(value.date).split(',')[1].trim() : 'No direct path';
    $('pathLabel').previousElementSibling.hidden = !last;
    $('elev').textContent = sun.elevation.toFixed(1)+'°';
    $('az').textContent = sun.azimuth.toFixed(1)+'°';
    draw();
  }

  // Coordinates are normalized to the edges of the pane. The illustration
  // behind the plot has no role in the visibility calculation.
  function draw() {
    const svg = $('plot');
    const w = svg.clientWidth, h = svg.clientHeight;
    if (!data || !w || !h) return;
    const x = v => (v + p.left) * w / (p.left + p.right);
    const y = v => (p.top - p.eye - v) * h / (p.top - p.bottom);
    let html = '';
    const baseline = y(0);
    if (baseline >= 0 && baseline <= h) {
      html += `<path d="M0 ${baseline}H${w}" stroke="#345978" stroke-width="1.2" stroke-dasharray="5 5" opacity=".62"/>
        <circle cx="${x(0)}" cy="${baseline}" r="4" fill="white" stroke="#345978" stroke-width="2"/>`;
      if (baseline < h-24) html += `<text x="${w-12}" y="${baseline+17}" text-anchor="end" font-size="12" font-weight="500" fill="#27445a">Eye level</text>`;
    }
    function curve(day, color, dash) {
      let d = '', pen = false;
      for (const a of day.path) {
        if (!a) { pen = false; continue; }
        const X=x(a.x), Y=y(a.y);
        if (X < -w || X > 2*w || Y < -h || Y > h*2) { pen=false; continue; }
        d += (pen?'L':'M')+X.toFixed(2)+' '+Y.toFixed(2);
        pen=true;
      }
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${dash ? 2 : 3.2}" stroke-dasharray="${dash || 'none'}" stroke-linecap="round"/>`;
    }
    html += curve(data,'#cf6000');
    for (const s of comparison) html += curve(s.day,s.color,'6 6');
    const point = Solar.project(Solar.position(selected,p),p);
    const px=x(point.x), py=y(point.y);
    const placed = [];
    const tags=[];
    for (let ms = data.start; ms < data.end; ms += 3600000) {
      const tick = Solar.project(Solar.position(ms,p),p);
      const X=x(tick.x),Y=y(tick.y);
      if (!tick.exposed || X<0 || X>w || Y<0 || Y>h) continue;
      if (point.exposed && Math.hypot(X-px,Y-py)<38) continue;
      html+=`<circle cx="${X}" cy="${Y}" r="3.6" fill="white" stroke="#c85c00" stroke-width="2"/>`;
      if (placed.some(t => Math.abs(t.x-X)<52 && Math.abs(t.y-Y)<18) || X<22 || X>w-23 || Y<22 || comparison.length) continue;
      const hour=Number(loc(ms).time.slice(0,2));
      const label = (hour%12 || 12) + (hour<12?' AM':' PM');
      const ty=Y-14;
      if (point.exposed && Math.abs(px-X)<44 && Math.abs(py-ty)<32) continue;
      tags.push(`<text x="${X}" y="${ty}" text-anchor="middle" fill="#784015" font-weight="600" font-size="12">${label}</text>`);
      placed.push({x:X,y:Y});
    }
    html+=tags.join('');
    if (point.exposed) {
      html += `<defs><radialGradient id="glow"><stop stop-color="#ffe273"/><stop offset="1" stop-color="#ffe273" stop-opacity="0"/></radialGradient></defs>
        <g transform="translate(${px},${py})"><circle r="42" fill="url(#glow)"/>
        <circle r="13" fill="#ffaf19" stroke="#fffbea" stroke-width="3"/>
        ${Array.from({length:12},(_,i)=>`<path d="M0 -18v-4" stroke="#ec8103" stroke-linecap="round" stroke-width="2" transform="rotate(${i*30})"/>`).join('')}</g>`;
    }
    svg.innerHTML = html;
  }

  function choose(ms) {
    if (!Number.isFinite(ms)) return;
    live = false;
    selected = ms;
    update();
  }
  function chooseWall() {
    if ($('date').validity.valid && $('time').validity.valid) {
      choose(Solar.instant($('date').value, $('time').value, p.zone));
    }
  }
  $('date').addEventListener('change', chooseWall);
  $('time').addEventListener('change', chooseWall);
  for (const input of [$('date'),$('time')]) {
    input.addEventListener('blur', () => { if (!input.validity.valid || live) update(); });
  }
  for (const [id, step] of [['prev',-1],['next',1]]) {
    $(id).onclick = () => choose(Solar.instant(Solar.isoDay(data.date,step),loc(selected).time,p.zone));
  }
  $('scrub').oninput = () => choose(data.start + $('scrub').valueAsNumber*60000);
  $('now').onclick = () => { live = true; update(); };
  $('compare').onchange = () => update(true);
  $('resetBtn').onclick = async () => {
    if (data && !confirm('Clear the saved window setup and turn off shade alerts in this browser?')) return;
    const clearing = alerts.reset();
    p = {};
    placeLabel = '';
    live = true;
    $('compare').checked = false;
    populate();
    apply();
    if (!await clearing) notify('Browser storage is unavailable. Could not clear saved settings.');
  };
  $('help').onclick = () => $('guide').showModal();
  $('close').onclick = () => $('guide').close();
  $('guide').onclick = e => {
    const box = $('guide').getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      $('guide').close();
  };
  for (const button of document.querySelectorAll('[data-dismiss]')) {
    button.onclick = () => button.closest('dialog').close();
  }
  function notify(message) {
    $('notice').textContent = message;
    $('notice').hidden = false;
  }
  function importSetup(url) {
    p = Config.readLink(url);
    placeLabel = '';
    live = true;
    populate();
    const imported = apply();
    const applied = p;
    imported.then(saved => {
      if (p === applied && $('begin').hidden)
        notify(saved ? 'Shared setup loaded and saved in this browser.' : 'Shared setup loaded for this session.');
    });
  }
  $('loadSetup').onclick = $('share').onclick = () => {
    $('exportPanel').hidden = !data;
    $('sharing-title').textContent = data ? 'Share setup' : 'Load setup';
    $('link').value = data ? Config.link(location.href,p) : '';
    $('localHint').hidden = location.protocol !== 'file:' &&
      !['localhost','127.0.0.1','[::1]'].includes(location.hostname);
    $('shareStatus').textContent = '';
    $('incoming').value = '';
    $('sharing').showModal();
  };
  $('link').onclick = () => $('link').select();
  $('copy').onclick = async () => {
    $('link').select();
    try {
      await navigator.clipboard.writeText($('link').value);
      $('shareStatus').textContent = 'Setup link copied.';
    } catch {
      $('shareStatus').textContent = 'Copy the selected link with your browser’s Copy command.';
    }
  };
  $('importForm').onsubmit = event => {
    event.preventDefault();
    try {
      importSetup($('incoming').value.trim());
      $('sharing').close();
    } catch {
      $('shareStatus').textContent = 'Invalid or incomplete setup link. Your settings are unchanged.';
    }
  };

  // Existing v1 settings predate labels. Read only validated values.
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey));
    if (saved) {
      p = Config.validate(saved);
      placeLabel = typeof saved.label === 'string' ? saved.label : '';
    }
  } catch { /* Unavailable or invalid local storage. Keep the setup blank. */ }
  const shared = new URL(location.href).searchParams.has('sunshade');
  let loaded = false;
  if (shared) {
    try {
      importSetup(location.href);
      loaded = true;
    } catch { /* Keep the last valid setup. */ }
    // Don't let a reload reapply an old link after measurements change.
    try { history.replaceState(null,'',location.pathname + location.hash); } catch { /* Some file viewers forbid this. */ }
  }
  if (!loaded) {
    populate();
    apply(undefined, false);
    if (shared) notify('Invalid setup link. Showing your existing setup.');
  }
  new ResizeObserver(draw).observe($('window'));
  setInterval(() => {
    alerts.tick();
    if (live && ![$('time'),$('date')].includes(document.activeElement)) update();
  }, 10000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    alerts.tick();
    if (live) update();
  });
  window.addEventListener('focus', alerts.tick);
})();
