// Classic script so the calculator also works directly from a local file.
const Solar = (() => {
  'use strict';
  const rad = Math.PI / 180;
  const { sin, cos, tan, asin, atan2, hypot } = Math;
  const zones = new Map();
  function local(ms, zone) {
    if (!zones.has(zone)) {
      zones.set(zone, new Intl.DateTimeFormat('en-US', {
        timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'
      }));
    }
    const parts = {};
    for (const { type, value } of zones.get(zone).formatToParts(ms)) parts[type] = value;
    return { date: parts.year + '-' + parts.month + '-' + parts.day,
      time: parts.hour + ':' + parts.minute, abbr: parts.timeZoneName };
  }
  const isoDay = (date, offset) =>
    new Date(Date.parse(date + 'T00:00Z') + offset * 86400000).toISOString().slice(0, 10);

  // Try both offsets around a transition. Use the first occurrence of a repeated
  // minute and move a skipped time forward by the size of the spring gap.
  function instant(date, time, zone) {
    const wall = Date.parse(date + 'T' + time + 'Z');
    const asWall = ms => {
      const v = local(ms, zone);
      return Date.parse(v.date + 'T' + v.time + 'Z');
    };
    const tries = [-1, 1].map(sign => {
      const near = wall + sign * 86400000;
      return wall + near - asWall(near);
    }).sort((a,b) => a - b);
    return tries.find(ms => asWall(ms) === wall) ?? tries[1];
  }

  // USNO approximate solar coordinates and local horizontal coordinates.
  // https://aa.usno.navy.mil/faq/sun_approx
  function position(ms, p) {
    const d = ms / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * d) * rad;
    const l = (280.459 + 0.98564736*d + 1.915*sin(g) + 0.020*sin(2*g)) * rad;
    const tilt = (23.439 - 0.00000036*d) * rad;
    const dec = asin(sin(tilt)*sin(l));
    const hour = (280.46061837 + 360.98564736629*d + p.lon)*rad -
      atan2(cos(tilt)*sin(l), cos(l));
    const lat = p.lat * rad;
    let h = asin(sin(lat)*sin(dec) + cos(lat)*cos(dec)*cos(hour)) / rad;
    // Standard atmospheric refraction near the visible horizon (Saemundsson).
    if (h > -1 && h < 89.9) h += 1.02 / (60*tan((h + 10.3/(h+5.11))*rad));
    const az = atan2(-sin(hour), tan(dec)*cos(lat) - sin(lat)*cos(hour)) / rad;
    return { elevation: h, azimuth: (az + 360) % 360 };
  }

  function project(sun, p) {
    const { elevation, azimuth } = sun;
    const h = elevation*rad, a = (azimuth - p.facing)*rad;
    const f = cos(h)*cos(a), s = cos(h)*sin(a), u = sin(h);
    const D = p.distance, T = p.top - p.eye, B = p.bottom - p.eye;
    // Allow the disk to overlap each edge by its radius plus a sampling margin.
    const r = sin(0.33 * rad);
    const gaps = [
      (T*f-D*u)/hypot(T,D), (p.right*f-D*s)/hypot(p.right,D),
      (D*u-B*f)/hypot(B,D), (p.left*f+D*s)/hypot(p.left,D), u
    ];
    const min = Math.min(...gaps);
    return {
      x: f > 0 ? D*s/f : Infinity, y: f > 0 ? D*u/f : Infinity,
      exposed: f > 0 && min >= -r, front: f > 0,
      edge: ['top','right','bottom','left','horizon'][gaps.indexOf(min)]
    };
  }
  function day(date, p) {
    const start = instant(date, '00:00', p.zone);
    const end = instant(isoDay(date, 1), '00:00', p.zone);
    const intervals = [], path = [];
    let active = null, previous;
    for (let ms = start; ms < end; ms += 10000) {
      const point = project(position(ms, p), p);
      if (point.exposed && !active) {
        active = { start: ms, end, edge: 'midnight' };
        intervals.push(active);
      }
      if (!point.exposed && active) {
        active.end = ms;
        active.edge = point.edge;
        active = null;
      }
      if (point.front && point.y >= 0 && point.y < 100000) {
        if (!previous || !previous.front || previous.y < 0) path.push(null);
        path.push({ x: point.x, y: point.y, ms });
      }
      previous = point;
    }
    const last = intervals.at(-1);
    const clear = last ? Math.ceil(last.end / 300000) * 300000 : start;
    return { date, start, end, intervals, clear, path };
  }
  return { local, instant, isoDay, position, project, day };
})();
if (typeof module !== 'undefined') module.exports = Solar;
