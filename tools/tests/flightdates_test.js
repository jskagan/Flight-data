// "When there flights to and/or from a location where there is a trip, use the
// departure and arrival dates of those flights as the beginning and end dates
// for that trip" (2026-12-23). Fixtures are synthetic.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
function extractFn(name) {
  const m = html.match(new RegExp(`(async function ${name}\\(|function ${name}\\()`));
  if (!m) throw new Error('missing ' + name);
  const start = m.index;
  let i = html.indexOf('(', start), paren = 0;
  for (; i < html.length; i++) {
    if (html[i] === '(') paren++;
    else if (html[i] === ')') { paren--; if (!paren) { i++; break; } }
  }
  let depth = 0;
  for (let j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') { depth--; if (!depth) return html.slice(start, j + 1); }
  }
}
const assert = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const api = new Function(`${extractFn('tripsyTripFlightDates')}\n${extractFn('tripsyApplyFlightDatesToTrips')}
  return { tripsyTripFlightDates, tripsyApplyFlightDatesToTrips };`)();

const flight = (dep, arr, extra) => ({ tripsyRaw: { resource: 'transportation', category: 'airplane', departureAt: dep, arrivalAt: arr }, ...extra });
const car = (dep, arr) => ({ tripsyRaw: { resource: 'transportation', category: 'car', departureAt: dep, arrivalAt: arr } });
const hotel = (s, e) => ({ tripsyRaw: { resource: 'hosting', startsAt: s, endsAt: e } });
const act = s => ({ tripsyRaw: { resource: 'activity', startsAt: s } });
const dates = evs => { const d = api.tripsyTripFlightDates({ events: evs }); return d.start + '|' + d.end; };

assert(dates([flight('2031-02-10T22:30:00', '2031-02-11T07:00:00'), hotel('2031-02-12', '2031-02-14'), flight('2031-02-17T18:29:00', '2031-02-17T22:02:00')]) === '2031-02-10|2031-02-17',
  'THE ASK: the flight out\'s departure day and the flight home\'s arrival day bound the trip');
assert(dates([flight('2031-03-01T23:00:00', '2031-03-03T05:30:00')]) === '2031-03-01|2031-03-03',
  'a single flight on a trip with nothing else gives both ends (an overnight arrival counts)');
assert(dates([flight('2031-02-10T09:00:00', '2031-02-10T17:00:00'), act('2031-02-12T19:00:00')]) === '2031-02-10|null',
  'only a flight there: the start follows it, the end is left alone');
assert(dates([act('2031-02-12T19:00:00'), flight('2031-02-17T09:00:00', '2031-02-17T12:00:00')]) === 'null|2031-02-17',
  'only a flight home: the end follows it, the start is left alone');
assert(dates([hotel('2031-02-01', '2031-02-20'), flight('2031-02-10T09:00:00', '2031-02-10T11:00:00')]) === 'null|null',
  'a flight in the middle of a trip decides neither');
assert(dates([flight('2031-02-10T09:00:00', '2031-02-10T12:00:00'), flight('2031-02-10T13:00:00', '2031-02-10T18:00:00'), act('2031-02-11T10:00:00'),
  flight('2031-02-15T08:00:00', '2031-02-15T11:00:00'), flight('2031-02-15T12:00:00', '2031-02-16T01:00:00')]) === '2031-02-10|2031-02-16',
  'connecting legs: the first leg out and the last leg home');
assert(dates([hotel('2031-02-12', '2031-02-14'), car('2031-02-10T09:00:00', '2031-02-10T10:00:00')]) === 'null|null', 'a trip with no flights keeps its dates (a car is not a flight)');
assert(dates([flight('2031-02-10T09:00:00', '2031-02-10T12:00:00', { hidden: true }), act('2031-02-12T10:00:00')]) === 'null|null', 'a hidden flight is ignored');
assert(dates([{ tripsyRaw: { resource: 'transportation', category: 'airplane' } }]) === 'null|null', 'an undated flight decides nothing');

const A = { key: 'A', start: '2031-02-12', end: '2031-02-14', events: [flight('2031-02-10T22:30:00', '2031-02-11T07:00:00'), hotel('2031-02-12', '2031-02-14'), flight('2031-02-17T18:29:00', '2031-02-17T22:02:00')] };
const B = { key: 'B', start: '2031-05-01', end: '2031-05-04', events: [hotel('2031-05-01', '2031-05-04')] };
const C = { key: 'C', start: '2031-06-10', end: '2031-06-17', events: [flight('2031-06-10T09:00:00', '2031-06-10T12:00:00'), flight('2031-06-17T09:00:00', '2031-06-17T12:00:00')] };
const out = api.tripsyApplyFlightDatesToTrips([A, B, C]);
assert(out[0].start === '2031-02-10' && out[0].end === '2031-02-17' && out[0] !== A && A.start === '2031-02-12', 'a trip whose dates disagree with its flights is corrected in a copy');
assert(out[0].events === A.events && out[0].key === 'A', 'everything else about the trip is kept');
assert(out[1] === B && out[2] === C, 'a trip with no flights, or already agreeing, is the same object');
const same = [B, C];
assert(api.tripsyApplyFlightDatesToTrips(same) === same, 'nothing to change returns the same array');
const D = api.tripsyApplyFlightDatesToTrips([{ key: 'D', start: '2031-01-01', end: '2031-01-02', events: [flight('2031-02-10T09:00:00', '2031-02-10T12:00:00'), act('2031-02-11T10:00:00')] }])[0];
assert(D.start === '2031-02-10' && D.end === '2031-02-10', 'a stored end left before the new start is pulled up to it, never an impossible range');
assert(api.tripsyApplyFlightDatesToTrips(null) === null, 'not an array: returned as is');

assert(/tripsyDecryptedTrips = tripsyApplyFlightDatesToTrips\(next\);/.test(extractFn('applyTripsyChangeToTrips')), 'every trip change re-derives the dates');
assert(/tripsyDecryptedTrips = tripsyApplyFlightDatesToTrips\(await fetchTripsDataFromDrive\(\)\);/.test(extractFn('ensureTripsyDecrypted')), 'saved trips are corrected as they load');
