// "Most of these events should not be showing up when I click the review button
// for the ny trip" (2026-12-23): a trip card's review badge opened the whole
// Review Parsed Docs queue. It now opens the page scoped to that trip, by the
// same rule the badge counts with. Fixtures are synthetic.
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
  const tripsyDayKey = v => String(v || '').slice(0, 10);
  const tripsyProposalIsCancellation = pev => !!pev && pev.action === 'cancel';
  const tripsyCancellationTargets = (pev, trips) => trips.filter(t => t.key === pev.cancelsIn).map(t => ({ trip: t }));
  const tripsyParseMatchTrips = (dayKey, trips) => trips.filter(t => dayKey && dayKey >= t.start && dayKey <= t.end);
  ${extractFn('tripsyProposalEventTripKeys')}
  ${extractFn('tripsyParseReviewScope')}
  return { tripsyProposalEventTripKeys, tripsyParseReviewScope };
`)();

const trips = [
  { key: 'A', start: '2031-02-10', end: '2031-02-17' },
  { key: 'B', start: '2030-12-09', end: '2030-12-11' },
];
const ev = (id, day, extra) => ({ id, resolution: 'pending', fields: { startsAt: day + 'T10:00:00' }, ...extra });
const proposals = [
  { id: 'p1', sourceFileName: 'one', events: [ev('e1', '2031-02-17'), ev('e2', '2030-12-10'), { ...ev('e3', '2031-02-12'), resolution: 'accepted' }] },
  { id: 'p2', events: [ev('e4', '2030-12-03'), { id: 'e5', resolution: 'pending', fields: {}, flightLeg: true }] },
  { id: 'p3', events: [{ id: 'e6', resolution: 'pending', action: 'cancel', cancelsIn: 'A', fields: { startsAt: '2030-01-01T00:00:00' } }] },
];
proposals[1].events[1].fields = { departureAt: '2031-02-11T08:00:00' };

assert(api.tripsyProposalEventTripKeys(proposals[0].events[0], trips).join() === 'A', 'an event belongs to the trip whose dates cover its day');
assert(api.tripsyProposalEventTripKeys(proposals[1].events[0], trips).length === 0, 'an event outside every trip belongs to none');
assert(api.tripsyProposalEventTripKeys(proposals[1].events[1], trips).join() === 'A', 'a transportation leg is placed by its departure');
assert(api.tripsyProposalEventTripKeys(proposals[2].events[0], trips).join() === 'A', 'a cancellation belongs to the trip holding the event it cancels');

const all = api.tripsyParseReviewScope(proposals, trips, null);
assert(all.proposals === proposals && all.hidden === 0, 'no trip scope returns everything untouched');
const a = api.tripsyParseReviewScope(proposals, trips, 'A');
assert(a.proposals.map(p => p.id + ':' + p.events.map(e => e.id).join('+')).join(' ') === 'p1:e1 p2:e5 p3:e6',
  'THE ASK: scoped to a trip, only that trip\'s pending events are listed');
assert(a.hidden === 2, 'and the pending events left out are counted (resolved ones are not)');
assert(a.proposals[0] !== proposals[0] && a.proposals[0].events[0] === proposals[0].events[0] && proposals[0].events.length === 3,
  'kept proposals are copies holding the SAME event objects; the stored proposal is untouched');
assert(a.proposals[0].sourceFileName === 'one', 'a copy keeps the proposal\'s own fields');
const b = api.tripsyParseReviewScope(proposals, trips, 'B');
assert(b.proposals.length === 1 && b.proposals[0].events[0].id === 'e2' && b.hidden === 4, 'another trip gets its own items');
assert(api.tripsyParseReviewScope(proposals, trips, 'ZZ').proposals.length === 0, 'a trip with nothing pending lists nothing');

// ---- source pins ----
assert(/data-tripsy-review-proposals\]"\)\.forEach\(btn => \{\s*btn\.addEventListener\("click", e => \{\s*e\.stopPropagation\(\);\s*navigate\('tripsyparsereview', btn\.dataset\.key \|\| undefined\);/.test(html),
  'the trip card badge opens the review page with its trip key');
assert(/if \(param !== undefined \|\| previousView !== 'tripsyparsereview'\) tripsyParseReviewTripKey = param \|\| null;/.test(html),
  'any other way in clears the scope; a re-render of the open page keeps it');
const review = extractFn('renderTripsyParseReview');
assert(/tripsyParseReviewScope\(everyPending, trips, scopeTrip \? scopeTrip\.key : null\)/.test(review), 'the page lists the scoped proposals');
assert(/data-parse-scope-all[\s\S]*tripsyParseReviewTripKey = null; renderTripsyParseReview\(\)/.test(review), 'Show all drops the scope');
assert(/scopeTrip \? \[\] : tripsyParseFindClusters\(unmatched\)/.test(review), 'no new-trip offers while scoped to a trip');
assert(/Nothing left to review for/.test(review), 'a scope with nothing left falls back to everything, saying so');
assert(/tripsyProposalEventTripKeys\(ev, trips\)\.forEach\(key => \{\s*pendingParseTripCounts\.set/.test(extractFn('renderTripsyEventsListImpl')),
  'the badge counts with the same rule the page filters by');
