// "When there are trips listed with flights that I am not on, list those trips
// below the trips I am on on the my trips page under a heading 'Other Trips'
// and for each trip indicate who is on that trip in its heading" (2026-12-23).
// Fixtures are synthetic.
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
const api = new Function(`
  const TRIPSY_OWNER_TRAVELER_FIRST_NAMES = ['jon', 'jonathan'];
  ${['tripsyParseTravelerNames', 'tripsyFlightPassengerNames', 'tripsyTripTravelers', 'tripsyTravelerIsOwner', 'tripsyTripIsOthers'].map(extractFn).join('\n')}
  return { tripsyParseTravelerNames, tripsyFlightPassengerNames, tripsyTripTravelers, tripsyTravelerIsOwner, tripsyTripIsOthers };
`)();
const flight = (raw, extra) => ({ tripsyRaw: { resource: 'transportation', category: 'airplane', ...raw }, ...extra });

assert(api.tripsyParseTravelerNames('Ann Example (seat 7C) and Bob Sample (seat 7B)').join('|') === 'Ann Example|Bob Sample', 'names split on "and", seat notes dropped');
assert(api.tripsyParseTravelerNames(' Ann Example,  bob sample ; Ann example ').join('|') === 'Ann Example|bob sample', 'commas and semicolons split; repeats dropped');
assert(api.tripsyParseTravelerNames('').length === 0 && api.tripsyParseTravelerNames(null).length === 0, 'nothing in, nothing out');

assert(api.tripsyFlightPassengerNames({ passengers: 'Ann Example, Bob Sample', notes: 'Passengers: Someone Else.' }).join('|') === 'Ann Example|Bob Sample', 'the Passengers field wins over the notes');
assert(api.tripsyFlightPassengerNames({ notes: 'Travelers: Ann Example (seat 7C) and Bob Sample (seat 7B). 1 checked bag per traveler.' }).join('|') === 'Ann Example|Bob Sample',
  'a "Travelers: ..." sentence in the notes is read, stopping at its full stop');
assert(api.tripsyFlightPassengerNames({ notes: 'Schedule change: new departure 6:29 PM. Passengers: Jonathan Example, Mo Example.' }).join('|') === 'Jonathan Example|Mo Example', 'a "Passengers: ..." sentence later in the notes is read');
assert(api.tripsyFlightPassengerNames({ notes: '4 passengers, lead Jonathan Example.' }).length === 0, 'a note that only counts passengers names nobody');
assert(api.tripsyFlightPassengerNames({ notes: '' }).length === 0, 'no passengers recorded -> unknown');

assert(api.tripsyTravelerIsOwner('Jonathan Example') && api.tripsyTravelerIsOwner('jon') && !api.tripsyTravelerIsOwner('Joseph Example') && !api.tripsyTravelerIsOwner('Jonas Example'),
  'the owner is matched by first name, whole word');

const others = { events: [flight({ notes: 'Travelers: Ann Example and Bob Sample.' }), flight({ passengers: 'Bob Sample' })] };
assert(api.tripsyTripTravelers(others).join('|') === 'Ann Example|Bob Sample' && api.tripsyTripIsOthers(others), 'THE ASK: a trip whose flights list only other people is an Other Trip');
const mine = { events: [flight({ passengers: 'Jonathan Example, Mo Example' })] };
assert(!api.tripsyTripIsOthers(mine), 'a trip whose flights list the owner is the owner\'s');
const mixed = { events: [flight({ passengers: 'Ann Example' }), flight({ passengers: 'Jon Example' })] };
assert(!api.tripsyTripIsOthers(mixed), 'the owner on any leg keeps the trip with the owner\'s');
assert(!api.tripsyTripIsOthers({ events: [flight({})] }) && !api.tripsyTripIsOthers({ events: [] }), 'a trip that does not say who is on it stays with the owner\'s');
assert(api.tripsyTripIsOthers({ travelers: 'Ann Example', events: [flight({ passengers: 'Jon Example' })] }), 'the trip\'s own Travelers field overrides its flights');
assert(!api.tripsyTripIsOthers({ travelers: 'Jon, Ann Example', events: [flight({ passengers: 'Ann Example' })] }), '...in both directions');
assert(!api.tripsyTripIsOthers({ events: [flight({ passengers: 'Ann Example' }, { hidden: true })] }), 'a hidden flight is ignored');
assert(!api.tripsyTripIsOthers({ events: [{ tripsyRaw: { resource: 'transportation', category: 'car', passengers: 'Ann Example' } }] }), 'only flights count');

// ---- source pins ----
const list = extractFn('renderTripsyEventsListImpl');
assert(/const otherTrips = trips\.filter\(tripsyTripIsOthers\);/.test(list), 'My Trips separates the trips the owner is not on');
assert(/const currentTrips = trips\.filter\(t => !isPastTrip\(t\) && !otherTrips\.includes\(t\)\);/.test(list)
  && /if \(!isPastTrip\(t\) \|\| otherTrips\.includes\(t\)\) continue;/.test(list), 'they leave both the current list and the past-year sections');
assert(list.indexOf('>Other Trips</div>') > list.indexOf('>Past Trips</div>') && list.indexOf('>Past Trips</div>') > 0, 'the Other Trips section comes last, below the owner\'s own trips');
assert(/tripsyTripIsOthers\(effectiveTrip\) \? `<div data-tripsy-trip-travelers[^`]*tripsyTripTravelers\(effectiveTrip\)\.join\(', '\)/.test(list), 'an Other Trip names its travelers in its heading');
assert(/data-tripsy-edit-trip-field="travelers"/.test(extractFn('renderTripsyEditTripPanel')) && /changes\.travelers = travelersVal/.test(extractFn('renderTripsyEditTripPanel')),
  'the trip edit form has a Travelers field, and clearing it saves');
assert(/\{ key: 'passengers', label: 'Passengers', kind: 'text', group: 'seat' \}/.test(html) && /'seatClass', 'seatNumber', 'passengers', 'notes'\]/.test(html),
  'a flight has a Passengers field, and the in-app parser fills it');
assert(/TRIPSY_TRIP_EDIT_TRIP_FIELDS = \['name', 'start', 'end', 'location', 'travelers'\]/.test(html), 'the trip-edits relay can set a trip\'s travelers');
