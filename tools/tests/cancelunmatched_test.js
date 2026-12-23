// A cancellation for a booking never put on a trip is dropped without asking,
// together with the pending booking it cancels. Synthetic fixtures only.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
function grab(name) {
  const m = new RegExp('(?:async )?function ' + name + '\\(').exec(src);
  if (!m) throw new Error('missing ' + name);
  let i = src.indexOf('{', src.indexOf(')', m.index)), d = 0, j = i;
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(m.index, j + 1);
}
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL: ' + msg); } };
let isOwner = true, tripsyDecryptedTrips, driveData, saves = 0;
const persistDriveData = async () => { saves++; };
const tripsyEventKey = raw => raw.resource + ':' + raw.id;
const tripsyProposalEventIsDuplicate = () => false;
const tripsyProposalEventIsLocalOuting = () => false;
eval(['tripsyParseIdentValue', 'tripsyParseFlightNumberIdent', 'tripsyProposalIsCancellation',
  'tripsyCancellationTargets', 'tripsyCancellationPendingTwins', 'tripsyAutoIgnoreDuplicateProposals'].map(grab).join('\n'));
const booking = (id, name, conf, start) => ({ id, resolution: 'pending', tripsyResource: 'activity',
  fields: { name, confirmation: conf, startsAt: start } });
const cancel = (id, name, conf, start) => ({ ...booking(id, name, conf, start), action: 'cancel' });
(async () => {
  // 1. unmatched cancellation + its pending booking: both go, other booking stays.
  tripsyDecryptedTrips = [{ key: 't1', events: [{ tripsyRaw: { resource: 'activity', id: 1, name: 'Cafe A', confirmation: 'K1', startsAt: '2030-01-02T19:00' } }] }];
  driveData = { tripsyAttachments: [], tripsyParseProposals: [
    { id: 'p1', events: [booking('b1', 'Diner X', '555', '2030-01-05T19:45')] },
    { id: 'p2', events: [cancel('c1', 'Diner X', '555', '2030-01-05T19:45')] },
    { id: 'p3', events: [booking('b2', 'Diner Y', '777', '2030-01-06T12:00')] },
  ] };
  let n = await tripsyAutoIgnoreDuplicateProposals();
  ok(n === 2, 'two events resolved, got ' + n);
  ok(driveData.tripsyParseProposals.length === 1 && driveData.tripsyParseProposals[0].id === 'p3', 'only the unrelated booking is left');
  ok(saves === 1, 'one save');
  // 2. cancellation of a TRACKED event stays for the owner.
  driveData = { tripsyAttachments: [], tripsyParseProposals: [
    { id: 'p4', events: [cancel('c2', 'Cafe A', 'K1', '2030-01-02T19:00')] } ] };
  n = await tripsyAutoIgnoreDuplicateProposals();
  ok(n === 0 && driveData.tripsyParseProposals[0].events[0].resolution === 'pending', 'matched cancellation is still shown');
  // 3. unmatched cancellation alone is dropped; a different confirmation is not its twin.
  driveData = { tripsyAttachments: [], tripsyParseProposals: [
    { id: 'p5', events: [cancel('c3', 'Diner Z', '900', '2030-01-07T18:00'), booking('b3', 'Diner Z', '901', '2030-01-07T18:00')] } ] };
  n = await tripsyAutoIgnoreDuplicateProposals();
  const evs = driveData.tripsyParseProposals[0].events;
  ok(n === 1 && evs[0].resolution === 'cancelled' && evs[0].autoIgnored === 'unmatched', 'lone cancellation dropped');
  ok(evs[1].resolution === 'pending', 'booking under another confirmation kept');
  // 4. trips not loaded: nothing happens.
  tripsyDecryptedTrips = [];
  driveData = { tripsyParseProposals: [{ id: 'p6', events: [cancel('c4', 'Q', '1', '2030-01-01T10:00')] }] };
  ok(await tripsyAutoIgnoreDuplicateProposals() === 0, 'no sweep without trips');
  console.log(`cancelunmatched: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
