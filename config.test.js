const test = require('node:test');
const assert = require('node:assert/strict');
const Config = require('./config.js');
const Solar = require('./solar.js');
const zone = require('./vendor/tz-lookup.js');
const unit = {lat:0,lon:0,zone:'UTC',facing:0,distance:1,eye:1,top:2,bottom:0,left:1,right:1};

test('no implicit location or window settings', () => {
  assert.equal(Solar.defaults, undefined);
  assert.throws(() => Config.validate({}));
  for (const key of Object.keys(unit)) {
    const partial = {...unit};
    delete partial[key];
    assert.throws(() => Config.validate(partial));
  }
});

test('GPS input stays local and preserves signed and cardinal decimal coordinates', () => {
  assert.deepEqual(Config.coordinates('0, 0'), {lat:0,lon:0});
  assert.deepEqual(Config.coordinates('  1.5° N, 2.5° W '), {lat:1.5,lon:-2.5});
  assert.deepEqual(Config.coordinates('-33.86 151.20'), {lat:-33.86,lon:151.2});
  assert.deepEqual(Config.coordinates('51.5074, −0.1278'), {lat:51.5074,lon:-0.1278});
  assert.equal(Config.coordinates('A street address'),null);
  for (const bad of ['91, 0','0, -181','1.234,','12, 13, 14']) {
    assert.throws(() => Config.coordinates(bad));
  }
});

test('automatic zones and compass bearings generalize across hemispheres', () => {
  assert.equal(zone(-33.86,151.215),'Australia/Sydney');
  assert.equal(zone(51.5074,-0.1278),'Europe/London');
  assert.deepEqual([0,90,180,270,360].map(Config.direction), ['North','East','South','West','North']);
  const sydney = {...unit,lat:-33.86,lon:151.215,zone:'Australia/Sydney'};
  const noon = Solar.position(Solar.instant('2027-06-21','12:00',sydney.zone),sydney);
  assert.equal(Solar.project(noon,{...sydney,facing:0}).exposed,true);
  assert.equal(Solar.project(noon,{...sydney,facing:180}).exposed,false);
});

test('setup links preserve all calculation inputs and omit labels and unrelated URL data', () => {
  const setup = {...unit,lat:-33.858,lon:151.215,facing:0,zone:'Australia/Sydney',left:0,right:2.4};
  for (const base of ['https://example.org/path/?token=private#old','file:///folder/index.html']) {
    const href = Config.link(base,{...setup,label:'Private address'});
    assert.match(href,/zone=Australia%2FSydney/);
    const exported = new URL(href);
    assert.equal(exported.hash,'');
    assert.doesNotMatch(exported.search,/private|label|token/i);
    assert.deepEqual(Config.readLink(href),setup);
  }
  assert.deepEqual(Config.validate(JSON.parse(JSON.stringify(unit))), unit);
});

test('missing, unsupported or out-of-range URL settings cannot override a valid setup', () => {
  const link = Config.link('https://example.org/', unit);
  for (const [key,value] of Object.entries({sunshade:'2',zone:'Unknown/Zone',distance:'',top:'0',facing:'361',lat:'NaN',lon:'-181'})) {
    const bad = new URL(link);
    bad.searchParams.set(key,value);
    assert.throws(() => Config.readLink(bad.href));
  }
  assert.throws(() => Config.readLink('https://example.org/?sunshade=1'));
  assert.throws(() => Config.validate({...unit, left:0, right:0}));
});
