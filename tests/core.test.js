const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const salonRaw = {
  name: 'Glow Parlour', whatsapp: '0300 1112223', area: 'Gulberg, Lahore',
  services: [{ name: 'Haircut', price: '1,500', mins: 45 }, { name: 'Facial', price: 2500, mins: 60 }, { name: '', price: 1, mins: 1 }],
  open: '11:00', close: '20:00', off: [1, 1, 9], step: 30
};
const salon = C.validateSalon(salonRaw).salon;
const now = new Date(2026, 11, 25, 14, 10); // Juma 25 Dec 2026, 2:10 pm

test('time and date helpers', () => {
  assert.equal(C.parseTime('14:30'), 870);
  assert.equal(C.parseTime('24:00'), null);
  assert.equal(C.timeLabel(870), '2:30 pm');
  assert.equal(C.timeLabel(0), '12:00 am');
  assert.equal(C.timeLabel(720), '12:00 pm');
  assert.equal(C.timeInput(545), '09:05');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.parseDate('2026-02-30'), null);
  assert.equal(C.dayLabel('2026-12-28'), 'Peer 28 Dec');
  assert.equal(C.dayLabel('2026-12-26', '2026-12-25'), 'Kal, Hafta 26 Dec');
});

test('salon validation cleans services, off days and phone', () => {
  assert.equal(salon.whatsapp, '923001112223');
  assert.equal(salon.services.length, 2);
  assert.equal(salon.services[0].price, 1500);
  assert.deepEqual(salon.off, [1]);
  assert.equal(salon.open, 660);
  const bad = C.validateSalon({ name: '', whatsapp: '123', services: [], open: '20:00', close: '11:00' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.name && bad.errors.whatsapp && bad.errors.services && bad.errors.hours);
  assert.ok(C.validateSalon(Object.assign({}, salonRaw, { services: [{ name: 'X', price: 1, mins: 2 }] })).errors.services);
});

test('salon link round trip, junk rejected', () => {
  const link = C.salonLink(salon);
  assert.ok(link.startsWith(C.LIVE_URL + '#s='));
  const h = C.parseHash(link.slice(link.indexOf('#')));
  assert.equal(h.kind, 's');
  assert.deepEqual(C.decodeSalon(h.code), salon);
  assert.equal(C.decodeSalon('abc'), null);
  assert.equal(C.parseHash('#x=1'), null);
  assert.equal(C.parseHash('#s=<script>'), null);
});

test('slots respect hours, job length, off day, and now', () => {
  const sat = C.slots(salon, '2026-12-26', 60, now);
  assert.equal(sat[0], 660);
  assert.equal(sat[sat.length - 1], 1140); // 7:00 pm + 60 = 8:00 pm close
  assert.deepEqual(C.slots(salon, '2026-12-28', 60, now), []); // Peer is off
  const today = C.slots(salon, '2026-12-25', 45, now);
  assert.equal(today[0], 900); // 2:10 pm + 30 min -> next 30-min slot 3:00 pm
  assert.deepEqual(C.slots(salon, '2026-12-24', 45, now), []); // past
  const days = C.bookableDays(salon, '2026-12-25');
  assert.equal(days.length, C.BOOK_DAYS);
  assert.equal(days.filter(d => !d.open).length, 2); // two Mondays in 14 days
});

test('booking validation', () => {
  const ok = C.validateBooking(salon, { services: [0, 1], date: '2026-12-26', time: 660, name: 'Ayesha', phone: '03211234567' }, now);
  assert.equal(ok.ok, true);
  assert.equal(ok.pick.price, 4000);
  assert.equal(ok.pick.mins, 105);
  const late = C.validateBooking(salon, { services: [0, 1], date: '2026-12-26', time: 1140, name: 'A', phone: '03211234567' }, now);
  assert.ok(late.errors.time, '105 min from 7 pm runs past closing');
  const bad = C.validateBooking(salon, { services: [], date: '2026-12-28', time: 660, name: '', phone: '12' }, now);
  assert.ok(bad.errors.services && bad.errors.date && bad.errors.name && bad.errors.phone);
  assert.ok(C.validateBooking(salon, { services: [0], date: '2027-02-01', time: 660, name: 'A', phone: '03211234567' }, now).errors.date);
});

test('booking message carries an add-to-diary link that decodes to an appointment', () => {
  const b = { services: [1], date: '2026-12-26', time: 960, name: 'Sara <b>', phone: '+92 321 1234567', note: 'Bridal trial', id: 'abc' };
  const msg = C.bookingMessage(salon, b);
  assert.match(msg, /\*Glow Parlour\*/);
  assert.match(msg, /Service: Facial/);
  assert.match(msg, /Din: Hafta 26 Dec/);
  assert.match(msg, /Time: 4:00 pm/);
  assert.match(msg, /Qeemat: Rs 2,500/);
  assert.match(msg, /Phone: 0321 1234567/);
  const link = msg.split('\n').pop();
  const h = C.parseHash(link.slice(link.indexOf('#')));
  assert.equal(h.kind, 'b');
  const a = C.decodeBooking(h.code);
  assert.equal(a.id, 'Labc');
  assert.equal(a.salonName, 'Glow Parlour');
  assert.deepEqual(a.services, ['Facial']);
  assert.equal(a.time, 960);
  assert.equal(a.mins, 60);
  assert.equal(a.price, 2500);
  assert.equal(a.phone, '923211234567');
  assert.equal(a.src, 'link');
  assert.equal(C.decodeBooking('zzz'), null);
});

test('clashes and free times', () => {
  const appts = [
    C.cleanAppt({ id: 'a', date: '2026-12-26', time: 660, mins: 60, services: ['Facial'], name: 'A' }),
    C.cleanAppt({ id: 'b', date: '2026-12-26', time: 780, mins: 45, services: ['Haircut'], name: 'B', status: 'cancelled' })
  ];
  const n = { id: 'n', date: '2026-12-26', time: 690, mins: 45, status: 'booked' };
  assert.deepEqual(C.clashes(appts, n).map(x => x.id), ['a']);
  assert.equal(C.clashes(appts, Object.assign({}, n, { time: 720 })).length, 0, 'back-to-back is fine');
  assert.equal(C.clashes(appts, Object.assign({}, n, { time: 780 })).length, 0, 'cancelled does not block');
  const free = C.freeTimes(salon, appts, n, now);
  assert.equal(free[0], 720);
  assert.ok(free.indexOf(690) < 0 && free.indexOf(630) < 0);
});

test('day summary counts money only for active bookings', () => {
  const d = '2026-12-26';
  const appts = [
    { id: '1', date: d, time: 700, mins: 30, price: 1000, status: 'done', services: ['x'], name: 'a' },
    { id: '2', date: d, time: 660, mins: 30, price: 2000, status: 'confirmed', services: ['x'], name: 'b' },
    { id: '3', date: d, time: 800, mins: 30, price: 500, status: 'noshow', services: ['x'], name: 'c' },
    { id: '4', date: d, time: 900, mins: 30, price: 700, status: 'cancelled', services: ['x'], name: 'd' },
    { id: '5', date: '2026-12-27', time: 900, mins: 30, price: 9000, status: 'booked', services: ['x'], name: 'e' }
  ].map(C.cleanAppt);
  const s = C.daySummary(appts, d);
  assert.deepEqual(s, { total: 2, done: 1, waiting: 1, noshow: 1, cancelled: 1, expected: 3000, earned: 1000 });
  assert.deepEqual(C.forDay(appts, d).map(a => a.id), ['2', '1', '3', '4']);
});

test('manual appointment validation', () => {
  const r = C.validateAppt({ name: 'Hina', phone: '', date: '2026-12-26', time: '15:30', services: ['Facial'], price: '2,500', mins: 60 });
  assert.equal(r.ok, true);
  assert.equal(r.appt.time, 930);
  assert.equal(r.appt.price, 2500);
  const bad = C.validateAppt({ name: '', phone: '123', date: 'x', time: '', services: [], price: 'abc' });
  assert.ok(bad.errors.name && bad.errors.phone && bad.errors.date && bad.errors.time && bad.errors.services && bad.errors.price);
});

test('client messages', () => {
  const a = C.cleanAppt({ id: 'x', date: '2026-12-26', time: 960, mins: 60, price: 2500, services: ['Facial'], name: 'Sara', phone: '03211234567' });
  const c = C.confirmText(salon, a, '2026-12-25');
  assert.match(c, /Sara/); assert.match(c, /confirm hai/); assert.match(c, /Kal, Hafta 26 Dec, 4:00 pm/); assert.match(c, /Pata: Gulberg/);
  assert.match(C.reminderText(salon, a, '2026-12-25'), /kal 4:00 pm par \*Glow Parlour\*/);
  assert.match(C.reminderText(salon, a, '2026-12-26'), /aaj 4:00 pm/);
  assert.match(C.otherTimeText(salon, a, [660, 720, 780, 840]), /12:00 pm, 1:00 pm, 2:00 pm\. Kaunsa/);
});

test('state cleaning, backup round trip, junk rejected', () => {
  const st = C.cleanState({ salon: salonRaw, appts: [{ id: 'a', date: '2026-12-26', time: 660, services: ['x'], name: 'A' }, { id: 'a', date: '2026-12-26', time: 700, services: ['x'] }, { date: 'bad' }] });
  assert.equal(st.appts.length, 1);
  const back = C.parseBackup(C.backupText(st));
  assert.deepEqual(back, st);
  assert.equal(C.parseBackup('{"app":"feeyaad","appts":[]}'), null);
  assert.equal(C.parseBackup('nope'), null);
  const empty = C.cleanState(null);
  assert.equal(empty.salon.open, 660);
  assert.equal(empty.appts.length, 0);
});

test('csv escapes and guards formulas', () => {
  const out = C.csv([C.cleanAppt({ id: 'a', date: '2026-12-26', time: 660, services: ['Hair, colour'], name: '=HACK()', note: 'say "hi"' })]);
  const line = out.split('\n')[1];
  assert.match(line, /^2026-12-26,11:00 am,'=HACK\(\),,"Hair, colour"/);
  assert.match(line, /"say ""hi"""$/);
});
