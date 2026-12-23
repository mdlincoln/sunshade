const test = require('node:test');
const assert = require('node:assert/strict');
const { local, instant, isoDay, project, day, position } = require('./solar.js');

// Synthetic, dimensionless geometry on a meridian. No user setup is needed.
const p = {lat:40,lon:0,zone:'UTC',facing:135,distance:1,eye:1,top:2,bottom:0,left:1.5,right:1.5};

test('front, back, side and top of the window', () => {
  const ray = (az, el, config=p) => project({azimuth:p.facing+az, elevation:el}, config);
  assert.equal(ray(0, 20).exposed, true);
  assert.equal(ray(180, 20).exposed, false);
  assert.equal(ray(0, -15).exposed, false);
  assert.equal(ray(0, 45.2).exposed, true); // lower edge of the disk
  assert.equal(ray(0, 46).exposed, false);
  assert.equal(ray(45, 40).exposed, false); // above the top off axis
  assert.equal(ray(0, 40).exposed, true);
  assert.equal(ray(0, 5, {...p,bottom:1.25}).exposed, false);
  const offCenter = {...p, right:0.25};
  assert.equal(ray(30, 10, offCenter).exposed, false);
  assert.equal(ray(-30, 10, offCenter).exposed, true);
});

test('seasonal top and side exits at a mid-latitude meridian', () => {
  for (const [date, expected, edge] of [
    ['2027-03-20','10:40','top'], ['2027-06-21','07:45','top'],
    ['2027-09-22','10:20','top'], ['2027-12-21','12:45','right']
  ]) {
    const d = day(date,p);
    assert.equal(local(d.clear,p.zone).time, expected);
    assert.equal(d.intervals.at(-1).edge, edge);
    assert.equal(project(position(d.clear,p),p).exposed, false);
  }
  const miss = day('2027-06-21',{...p, distance:2});
  assert.equal(miss.intervals.length,0);
  assert.equal(miss.clear,miss.start);
});

test('a midday break cannot trigger an early opening recommendation', () => {
  const d = day('2027-12-21',{...p,facing:160,top:1.5,left:5,right:5});
  assert.equal(d.intervals.length,2);
  assert.ok(d.intervals[0].end < d.intervals[1].start);
  assert.ok(d.clear >= d.intervals[1].end && d.clear-d.intervals[1].end < 300000);
});

test('local dates handle daylight saving, leap days and zone offsets', () => {
  const zone = 'America/New_York';
  assert.equal(isoDay('2028-02-28',1),'2028-02-29');
  for (const [date, hours] of [['2027-03-14',23],['2027-11-07',25]]) {
    const d = day(date,{...p,zone});
    assert.equal((d.end-d.start)/3600000,hours);
  }
  const spring = instant('2027-03-14','02:30',zone);
  assert.equal(local(spring,zone).time,'03:30');
  const fall = instant('2027-11-07','01:30',zone);
  assert.equal(new Date(fall).toISOString(),'2027-11-07T05:30:00.000Z');
  assert.equal(local(fall+3600000,zone).time,'01:30');
  assert.equal(instant('2027-01-01','05:45','Asia/Kathmandu'),Date.UTC(2027,0,1));
});
