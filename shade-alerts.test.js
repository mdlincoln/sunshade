const test = require('node:test');
const assert = require('node:assert/strict');
const {day, instant, local} = require('./solar.js');
const {openingForDay, due} = require('./shade-alerts.js');

const setup = {lat:40, lon:0, zone:'UTC', facing:160, distance:1, eye:1, top:1.5, bottom:0, left:5, right:5};
const winter = '2027-12-21';

test('a gap arms only the rounded final opening; the exact cutoff is due but cannot arm', () => {
  const today = day(winter, setup);
  const [first, last] = today.intervals;
  assert.equal(today.intervals.length, 2);
  assert.ok(last.end < today.clear);
  const gap = (first.end + last.start) / 2;
  const arm = {at: openingForDay(today, gap), date: winter, generation: 1};
  assert.equal(arm.at, today.clear);
  assert.equal(due(arm, last.end, winter, 1), false);
  assert.equal(due(arm, today.clear - 1, winter, 1), false);
  assert.equal(due(arm, today.clear, winter, 1), true);
  assert.equal(due(arm, today.clear + 10000, winter, 1), true);
  assert.equal(openingForDay(today, today.clear), null);
  assert.equal(openingForDay(today, today.clear + 10000), null);
});

test('days with no direct sun or an opening at or past midnight do not arm', () => {
  const today = day(winter, {...setup, facing:0, left:1, right:1});
  assert.equal(today.intervals.length, 0);
  assert.equal(openingForDay(today, today.start), null);
  const edge = {...today, intervals:[{start:today.start, end:today.end}]};
  assert.equal(openingForDay({...edge, clear:today.end}, today.start), null);
  assert.equal(openingForDay({...edge, clear:today.end + 1}, today.start), null);
});

test('an old local date or a changed or incomplete setup invalidates a due opening', () => {
  const p = {...setup, zone:'America/New_York'};
  const today = day(winter, p);
  const arm = {at: openingForDay(today, today.start), date:winter, generation:1};
  assert.ok(arm.at);
  const midnight = instant('2027-12-22', '00:00', p.zone);
  assert.equal(due(arm, midnight - 1, local(midnight - 1, p.zone).date, 1), true);
  const next = local(midnight, p.zone).date;
  assert.equal(next, '2027-12-22');
  assert.equal(due(arm, midnight, next, 1), false);
  assert.equal(due(arm, arm.at, winter, 2), false);
  assert.equal(due(null, arm.at, winter, 1), false);
  assert.ok(openingForDay(day(next, p), midnight) > midnight);
});
