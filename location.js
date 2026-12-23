// Use a draft so dismissing the picker never changes the saved setup.
function setupLocation(getSettings, save) {
  const $ = id => document.getElementById(id);
  const dialog = $('location');
  const status = $('searchStatus'), results = $('results');
  const zone = $('zone');
  const zones = new Set();
  function addZone(name) {
    if (!zones.has(name)) {
      zones.add(name);
      zone.add(new Option(name.replaceAll('_',' '), name));
    }
  }
  for (const name of ['UTC',Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(Intl.supportedValuesOf?.('timeZone') ?? [])]) addZone(name);

  let draftLabel, request;
  function stop() {
    request?.abort();
    request = null;
    results.replaceChildren();
    status.textContent = '';
    $('find').disabled = false;
    $('locate').disabled = false;
  }
  function detectZone() {
    zone.value = '';
    if (!$('lat').validity.valid || !$('lon').validity.valid) return;
    try {
      const guess = tzlookup($('lat').valueAsNumber, $('lon').valueAsNumber);
      if (!Config.validZone(guess)) throw Error();
      addZone(guess);
      zone.value = guess;
    } catch {
      status.textContent = 'Select the time zone for these coordinates.';
    }
  }
  function setPoint({lat,lon,label = ''}) {
    stop();
    $('query').value = '';
    $('lat').value = lat;
    $('lon').value = lon;
    draftLabel = label;
    status.textContent = label || 'Coordinates updated. Check the time zone below.';
    detectZone();
    $('savePlace').disabled = false;
  }
  function open() {
    const {lat,lon,zone:name,label} = getSettings();
    setPoint({lat:lat ?? '',lon:lon ?? '',label});
    if (name) addZone(name);
    zone.value = name || '';
    status.textContent = '';
    dialog.showModal();
  }
  $('editPlace').onclick = $('address').onclick = open;
  dialog.onclose = stop;
  for (const id of ['lat','lon']) $(id).oninput = () => {
    stop();
    draftLabel = '';
    $('query').value = '';
    $('savePlace').disabled = false;
    detectZone();
  };
  $('query').oninput = () => {
    stop();
    $('savePlace').disabled = !!$('query').value.trim();
  };
  $('placeForm').onsubmit = event => {
    event.preventDefault();
    if ($('savePlace').disabled) return;
    save({lat:$('lat').valueAsNumber, lon:$('lon').valueAsNumber, zone:zone.value},draftLabel);
    dialog.close();
  };

  // Only an explicit place search uses the network. Keep failed searches
  // separate from the current coordinates and ignore late GPS responses.
  function start(message) {
    stop();
    request = new AbortController();
    status.textContent = message;
    $('find').disabled = $('locate').disabled = $('savePlace').disabled = true;
    return request.signal;
  }
  function finish(message) {
    stop();
    status.textContent = message;
    $('savePlace').disabled = !!$('query').value.trim();
  }
  $('locate').onclick = () => {
    if (!navigator.geolocation) {
      finish('Location is unavailable here. Paste GPS coordinates or enter them below.');
      return;
    }
    const signal = start('Waiting for your device location…');
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!signal.aborted) setPoint({lat:+coords.latitude.toFixed(6),lon:+coords.longitude.toFixed(6)});
    }, () => {
      if (!signal.aborted) finish('Could not get your location. Enter coordinates or search for an address.');
    }, {timeout:12000, maximumAge:60000, enableHighAccuracy:true});
  };

  $('search').onsubmit = async event => {
    event.preventDefault();
    const query = $('query').value.trim();
    if (!query || request) return;
    try {
      const point = Config.coordinates(query);
      if (point) return setPoint(point);
    } catch (error) {
      finish(error.message);
      return;
    }
    const signal = start('Looking up this address…');
    const timer = setTimeout(() => {
      if (!signal.aborted) finish('Search timed out. Try again or enter GPS coordinates.');
    }, 12000);
    try {
      const url = new URL('https://photon.komoot.io/api/');
      url.search = new URLSearchParams({q:query,limit:5,lang:'en'});
      const response = await fetch(url, {signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if (!response.ok) throw Error();
      const {features} = await response.json();
      if (signal.aborted) return;
      finish('Choose the matching location.');
      for (const {properties:place,geometry} of features) {
        const [lon,lat] = geometry.coordinates;
        if (!Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lon) || Math.abs(lon)>180) continue;
        const street = [place.housenumber,place.street].filter(Boolean).join(' ');
        const label = [...new Set([place.name,street,place.city,place.state,place.country].filter(Boolean))].join(', ');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label || lat + ', ' + lon;
        button.onclick = () => setPoint({lat,lon,label});
        results.append(button);
      }
      if (!results.childElementCount) status.textContent = 'No match. Add a city or enter GPS coordinates.';
    } catch {
      if (!signal.aborted) finish('Address lookup is unavailable. Try again or enter GPS coordinates.');
    } finally { clearTimeout(timer); }
  };
}
