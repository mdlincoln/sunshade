// Settings are shared as plain URL parameters. Never include search text,
// result labels, or the clock. Only the user supplies physical dimensions.
const Config = (() => {
  const measures = [
    ['facing','Window direction', 0, 360],
    ['distance','Eyes to window', 0],
    ['eye','Seated eye height', 0],
    ['top','Window top from floor', 0],
    ['bottom','Sill from floor', 0],
    ['left','Distance to left edge', 0],
    ['right','Distance to right edge', 0]
  ];
  const bounds = [...measures, ['lat','Latitude',-90,90], ['lon','Longitude',-180,180]];
  const validZone = zone => {
    if (typeof zone !== 'string' || !zone) return false;
    try { new Intl.DateTimeFormat('en-US', {timeZone:zone}); return true; }
    catch { return false; }
  };
  function validate(values) {
    if (!values || typeof values !== 'object') throw Error('Missing settings.');
    const clean = {};
    for (const [key,label,min,max] of bounds) {
      const n = values[key];
      if (!Number.isFinite(n)) throw Error('Enter a value for ' + label.toLowerCase() + '.');
      if (max !== undefined && (n < min || n > max)) throw Error(label + ' must be between ' + min + ' and ' + max + '.');
      if (n < min) throw Error(label + ' cannot be negative.');
      if (n === 0 && ['distance','eye','top'].includes(key)) throw Error(label + ' must be positive.');
      clean[key] = n;
    }
    if (!validZone(values.zone)) throw Error('Choose a valid time zone.');
    if (clean.top <= clean.bottom) throw Error('Window top must be higher than the sill.');
    if (clean.left + clean.right === 0) throw Error('The window must have some width.');
    return {...clean, zone:values.zone};
  }
  function link(base, settings) {
    const url = new URL(base);
    url.hash = '';
    url.search = new URLSearchParams({sunshade:1,...validate(settings)}).toString();
    return url.href;
  }
  function readLink(text) {
    const query = new URL(text).searchParams;
    if (query.get('sunshade') !== '1') throw Error('Use a Sunshade setup link.');
    const values = {zone:query.get('zone')};
    for (const [key] of bounds) {
      const raw = query.get(key);
      if (!raw?.trim()) throw Error('The setup link is incomplete.');
      values[key] = Number(raw);
    }
    return validate(values);
  }
  // Return null only for a place query. Malformed coordinates stay local.
  function coordinates(query) {
    const text = query.trim().replace(/−/g,'-');
    const match = text.match(/^([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([NS]?)(?:\s*[,;]\s*|\s+)([+-]?(?:\d+\.?\d*|\.\d+))\s*°?\s*([EW]?)$/i);
    if (!match) {
      if (/^[\d.,;°\s+NSEW'"′″-]+$/i.test(text) && /\d/.test(text))
        throw Error('Enter latitude and longitude in decimal degrees, separated by a comma.');
      return null;
    }
    const signed = (n, hemisphere) => hemisphere ?
      Math.abs(Number(n)) * (/[SW]/i.test(hemisphere) ? -1 : 1) : Number(n);
    const lat = signed(match[1], match[2]), lon = signed(match[3], match[4]);
    if (Math.abs(lat)>90 || Math.abs(lon)>180) throw Error('Latitude must be within ±90° and longitude within ±180°.');
    return {lat,lon};
  }
  function direction(angle) {
    return ['North','Northeast','East','Southeast','South','Southwest','West','Northwest'][Math.round(angle/45)%8];
  }
  return {measures,validZone,validate,link,readLink,coordinates,direction};
})();
if (typeof module !== 'undefined') module.exports = Config;
