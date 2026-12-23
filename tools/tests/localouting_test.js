// "When there are restaurant or theater or sports reservations that are in or
// around Los Angeles, do not ask to include them in any trip" (2026-12-23).
// A parsed dining / show / game activity at a Los Angeles-area address is
// auto-ignored by the duplicate sweep. Fixtures are synthetic.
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
const extractConst = name => {
  const i = html.indexOf('const ' + name + ' = ');
  if (i < 0) throw new Error('missing ' + name);
  return html.slice(i, html.indexOf(');', i) + 2);
};
const assert = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

const api = new Function(`
  const tripsyProposalIsCancellation = pev => !!pev && pev.action === 'cancel';
  ${extractConst('TRIPSY_LOCAL_OUTING_CATEGORIES')}
  ${extractConst('TRIPSY_LA_AREA_PLACES')}
  ${extractFn('tripsyAddressIsLaArea')}
  ${extractFn('tripsyProposalEventIsLocalOuting')}
  return { tripsyAddressIsLaArea, tripsyProposalEventIsLocalOuting };
`)();
const la = api.tripsyAddressIsLaArea;
for (const a of ['100 Example Ave, Santa Monica, CA 90401', '1 Sample Blvd, Brentwood, CA 90049', 'Some Arena, Los Angeles, CA',
  'Some Stadium, Inglewood, CA', '5 Test Dr, Pacific Palisades, CA 90272', 'An Estate, Toluca Lake, CA',
  '9 Demo St, Beverly Hills, California 90210, USA', '2 Other Rd, Somewhere, CA 91604']) {
  assert(la(a) === true, 'LA area: ' + a);
}
for (const a of ['132 Lake Rd, Mammoth Lakes, CA 93546', '1 Main St, Brentwood, TN 37027', 'A Theatre, New York, NY',
  '3 Canal St, Venice, FL 34285', 'Hollywood, FL', '1 Bay St, San Francisco, CA 94105', 'Venice, Italy', '', null,
  'Los Angeles', '7 Pine St, Glendale, AZ 85301']) {
  assert(la(a) === false, 'not LA area: ' + JSON.stringify(a));
}
const pev = (resource, category, address, extra) => ({ tripsyResource: resource, resolution: 'pending', fields: { category, address }, ...extra });
const local = api.tripsyProposalEventIsLocalOuting;
const LA = '100 Example Ave, Santa Monica, CA 90401';
assert(local(pev('activity', 'restaurant', LA)), 'THE ASK: a restaurant reservation in the LA area');
assert(local(pev('activity', 'theater', LA)) && local(pev('activity', 'concert', LA)), 'a show in the LA area');
assert(local(pev('activity', 'sports', 'Some Arena, Los Angeles, CA')), 'a game in the LA area');
assert(!local(pev('activity', 'restaurant', '10 Slope Rd, Mammoth Lakes, CA 93546')), 'a restaurant elsewhere is still offered');
assert(!local(pev('activity', 'theater', 'A Theatre, New York, NY')), 'a show elsewhere is still offered');
assert(local(pev('activity', 'event', LA)), 'a general event in the LA area (same-day follow-up)');
assert(!local(pev('activity', 'event', 'A Hall, New York, NY')), 'a general event elsewhere is still offered');
assert(!local(pev('activity', 'appointment', LA)) && !local(pev('activity', '', LA)),
  'an LA appointment or an uncategorized activity is still offered');
assert(!local(pev('hosting', 'restaurant', LA)) && !local(pev('transportation', 'airplane', LA)), 'lodging and transportation never count');
assert(!local(pev('activity', 'restaurant', '')), 'no address, no judgement -- still offered');
assert(!local(pev('activity', 'restaurant', LA, { action: 'cancel' })), 'a cancellation is never auto-ignored');
assert(/tripsyProposalEventIsDuplicate\(ev, trips\) \? 'duplicate'\s*: \(tripsyProposalEventIsLocalOuting\(ev\) \? 'local' : ''\)/.test(extractFn('tripsyAutoIgnoreDuplicateProposals')),
  "the sweep resolves a local outing as rejected with autoIgnored 'local'");
