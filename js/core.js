/* Baari core: pure logic, no DOM. Used by the page and by node tests.
   Times are minutes after midnight (660 = 11:00 am). Dates are local "YYYY-MM-DD". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BaariCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIVE_URL = 'https://marslanabbas.github.io/baari/';
  var DAYS = ['Itwaar', 'Peer', 'Mangal', 'Budh', 'Jumeraat', 'Juma', 'Hafta'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var BOOK_DAYS = 14;          // how far ahead clients can book
  var MAX_SERVICES = 25;
  var STATUSES = ['booked', 'confirmed', 'done', 'noshow', 'cancelled'];

  /* ---------- small helpers ---------- */
  function str(v, max) {
    return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function num(v) {
    if (typeof v === 'string') v = v.replace(/,/g, '').trim();
    if (v === '' || v == null) return 0;
    var n = Number(v);
    return isFinite(n) && n >= 0 ? Math.round(n) : NaN;
  }
  function money(n) { return 'Rs ' + Math.round(n || 0).toLocaleString('en-US'); }
  function normalizePhone(s) {
    var d = String(s == null ? '' : s).replace(/\D/g, '');
    if (d.indexOf('0092') === 0) d = d.slice(2);
    if (d.length === 11 && d.indexOf('03') === 0) d = '92' + d.slice(1);
    else if (d.length === 10 && d.charAt(0) === '3') d = '92' + d;
    return /^923\d{9}$/.test(d) ? d : null;
  }
  function prettyPhone(p92) { return p92 ? '0' + p92.slice(2, 5) + ' ' + p92.slice(5) : ''; }
  function waLink(phone92, text) { return 'https://wa.me/' + phone92 + '?text=' + encodeURIComponent(text); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- time & dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseTime(s) {                       // "14:30" -> 870
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var hh = +m[1], mm = +m[2];
    return hh < 24 && mm < 60 ? hh * 60 + mm : null;
  }
  function timeInput(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }   // 870 -> "14:30"
  function timeLabel(min) {                     // 870 -> "2:30 pm"
    var hh = Math.floor(min / 60) % 24, mm = min % 60;
    var ap = hh < 12 ? 'am' : 'pm', h12 = hh % 12 || 12;
    return h12 + ':' + pad(mm) + ' ' + ap;
  }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(k) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || ''));
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return dateKey(d) === k ? d : null;
  }
  function addDays(k, n) { var d = parseDate(k); d.setDate(d.getDate() + n); return dateKey(d); }
  function weekday(k) { return parseDate(k).getDay(); }
  function dayLabel(k, today) {                 // "Peer 28 Dec", or "Aaj" / "Kal"
    var d = parseDate(k);
    var base = DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
    if (today) {
      if (k === today) return 'Aaj, ' + base;
      if (k === addDays(today, 1)) return 'Kal, ' + base;
    }
    return base;
  }
  function dayShort(k) { var d = parseDate(k); return { day: DAYS[d.getDay()].slice(0, 3), date: d.getDate(), month: MONTHS[d.getMonth()] }; }

  /* ---------- salon settings ---------- */
  function cleanSalon(raw) {
    raw = raw || {};
    var services = (Array.isArray(raw.services) ? raw.services : []).slice(0, MAX_SERVICES).map(function (s) {
      return { name: str(s && s.name, 40), price: num(s && s.price), mins: num(s && s.mins) };
    });
    var off = (Array.isArray(raw.off) ? raw.off : []).map(Number).filter(function (d, i, a) { return d >= 0 && d <= 6 && d % 1 === 0 && a.indexOf(d) === i; }).sort();
    var step = [15, 30, 60].indexOf(Number(raw.step)) >= 0 ? Number(raw.step) : 30;
    return {
      name: str(raw.name, 40),
      whatsapp: str(raw.whatsapp, 20),
      area: str(raw.area, 60),
      services: services,
      open: typeof raw.open === 'number' ? raw.open : parseTime(raw.open),
      close: typeof raw.close === 'number' ? raw.close : parseTime(raw.close),
      off: off,
      step: step,
      note: str(raw.note, 120)
    };
  }
  function validateSalon(raw) {
    var s = cleanSalon(raw), e = {};
    if (!s.name) e.name = 'Salon ka naam likhein';
    var w = normalizePhone(s.whatsapp);
    if (!w) e.whatsapp = 'Sahi WhatsApp number likhein (03XX XXXXXXX)';
    var good = s.services.filter(function (x) { return x.name; });
    if (!good.length) e.services = 'Kam az kam ek service likhein';
    good.forEach(function (x) {
      if (isNaN(x.price)) e.services = '"' + x.name + '" ki qeemat sahi nahi';
      else if (isNaN(x.mins) || x.mins < 5 || x.mins > 600) e.services = '"' + x.name + '" ka time 5 se 600 minute ke beech likhein';
    });
    if (s.open == null || s.close == null) e.hours = 'Khulne aur band hone ka time likhein';
    else if (s.close <= s.open) e.hours = 'Band hone ka time khulne ke baad hona chahiye';
    if (s.off.length === 7) e.hours = 'Kam az kam ek din khula rakhein';
    var ok = !Object.keys(e).length;
    if (ok) { s.whatsapp = w; s.services = good; }
    return { ok: ok, errors: e, salon: ok ? s : null };
  }

  /* ---------- links (base64url JSON in the hash) ---------- */
  function b64urlEncode(text) {
    var bytes = unescape(encodeURIComponent(text));
    var b = typeof btoa === 'function' ? btoa(bytes) : Buffer.from(bytes, 'binary').toString('base64');
    return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(code) {
    var b = code.replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    var bytes = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
    return decodeURIComponent(escape(bytes));
  }
  function encodeSalon(s) {
    var c = { v: 1, n: s.name, w: s.whatsapp, o: s.open, c: s.close, s: s.services.map(function (x) { return [x.name, x.price, x.mins]; }) };
    if (s.area) c.a = s.area;
    if (s.off.length) c.f = s.off;
    if (s.step !== 30) c.p = s.step;
    if (s.note) c.m = s.note;
    return b64urlEncode(JSON.stringify(c));
  }
  function decodeSalon(code) {
    try {
      var c = JSON.parse(b64urlDecode(String(code || '')));
      if (!c || c.v !== 1) return null;
      var r = validateSalon({
        name: c.n, whatsapp: c.w, area: c.a, open: c.o, close: c.c, off: c.f, step: c.p, note: c.m,
        services: (c.s || []).map(function (x) { return { name: x && x[0], price: x && x[1], mins: x && x[2] }; })
      });
      return r.ok ? r.salon : null;
    } catch (err) { return null; }
  }
  function salonLink(s, base) { return (base || LIVE_URL) + '#s=' + encodeSalon(s); }
  function parseHash(hash) {
    var m = /^#?([sb])=([A-Za-z0-9_-]+)$/.exec(String(hash || ''));
    return m ? { kind: m[1], code: m[2] } : null;
  }

  /* ---------- slots ---------- */
  function bookableDays(s, today) {
    var out = [];
    for (var i = 0; i < BOOK_DAYS; i++) {
      var k = addDays(today, i);
      out.push({ key: k, open: s.off.indexOf(weekday(k)) < 0 });
    }
    return out;
  }
  /* Start times where a job of `mins` fits before closing. For today, only times at least 30 min from now. */
  function slots(s, date, mins, now) {
    if (!parseDate(date) || s.off.indexOf(weekday(date)) >= 0 || !(mins > 0)) return [];
    var earliest = s.open;
    if (now && date === dateKey(now)) {
      var nowMin = now.getHours() * 60 + now.getMinutes() + 30;
      earliest = Math.max(earliest, Math.ceil(nowMin / s.step) * s.step);
    } else if (now && date < dateKey(now)) return [];
    var out = [];
    for (var t = s.open; t + mins <= s.close; t += s.step) if (t >= earliest) out.push(t);
    return out;
  }
  function pick(s, idx) {
    var list = (idx || []).map(function (i) { return s.services[i]; }).filter(Boolean);
    return {
      names: list.map(function (x) { return x.name; }),
      price: list.reduce(function (a, x) { return a + x.price; }, 0),
      mins: list.reduce(function (a, x) { return a + x.mins; }, 0)
    };
  }

  /* ---------- booking request (client side) ---------- */
  function validateBooking(s, b, now) {
    var e = {}, p = pick(s, b.services);
    if (!p.names.length) e.services = 'Service chunein';
    var today = dateKey(now), last = addDays(today, BOOK_DAYS - 1);
    if (!parseDate(b.date) || b.date < today || b.date > last) e.date = 'Din chunein';
    else if (s.off.indexOf(weekday(b.date)) >= 0) e.date = 'Is din salon band hai';
    else if (slots(s, b.date, p.mins, now).indexOf(b.time) < 0) e.time = 'Time chunein';
    if (!str(b.name, 40)) e.name = 'Apna naam likhein';
    if (!normalizePhone(b.phone)) e.phone = 'Sahi mobile number likhein (03XX XXXXXXX)';
    return { ok: !Object.keys(e).length, errors: e, pick: p };
  }
  function encodeBooking(s, b) {
    var p = pick(s, b.services);
    return b64urlEncode(JSON.stringify({ v: 1, sn: s.name, d: b.date, t: b.time, m: p.mins, r: p.price, x: p.names,
      n: str(b.name, 40), p: normalizePhone(b.phone), o: str(b.note, 140), i: b.id || uid() }));
  }
  function decodeBooking(code) {
    try {
      var c = JSON.parse(b64urlDecode(String(code || '')));
      if (!c || c.v !== 1 || !parseDate(c.d)) return null;
      var a = cleanAppt({ id: 'L' + str(c.i, 20), date: c.d, time: c.t, mins: c.m, price: c.r, services: c.x, name: c.n,
        phone: c.p, note: c.o, status: 'booked', src: 'link' });
      if (!a || !a.services.length) return null;
      a.salonName = str(c.sn, 40);
      return a;
    } catch (err) { return null; }
  }
  function bookingMessage(s, b, base) {
    var p = pick(s, b.services), code = encodeBooking(s, b);
    var L = [
      'Assalam o Alaikum! Mujhe appointment chahiye.',
      '',
      '*' + s.name + '*',
      'Service: ' + p.names.join(', '),
      'Din: ' + dayLabel(b.date),
      'Time: ' + timeLabel(b.time) + ' (takreeban ' + p.mins + ' min)',
      'Qeemat: ' + money(p.price),
      'Naam: ' + str(b.name, 40),
      'Phone: ' + prettyPhone(normalizePhone(b.phone))
    ];
    var note = str(b.note, 140);
    if (note) L.push('Note: ' + note);
    L.push('', 'Please confirm kar dein. Shukriya!', '', '_Salon ke liye, diary mein add karein:_', (base || LIVE_URL) + '#b=' + code);
    return L.join('\n');
  }

  /* ---------- diary (owner side) ---------- */
  function cleanAppt(a) {
    a = a || {};
    var time = typeof a.time === 'number' ? a.time : parseTime(a.time);
    if (!parseDate(a.date) || time == null || time < 0 || time >= 1440) return null;
    var mins = num(a.mins), price = num(a.price);
    var services = (Array.isArray(a.services) ? a.services : [a.services]).map(function (x) { return str(x, 40); }).filter(Boolean).slice(0, 10);
    return {
      id: str(a.id, 24) || uid(),
      date: a.date, time: time,
      mins: isNaN(mins) || mins < 5 ? 30 : Math.min(mins, 720),
      price: isNaN(price) ? 0 : price,
      services: services,
      name: str(a.name, 40) || 'Client',
      phone: normalizePhone(a.phone) || '',
      note: str(a.note, 140),
      status: STATUSES.indexOf(a.status) >= 0 ? a.status : 'booked',
      src: a.src === 'link' ? 'link' : 'manual',
      created: typeof a.created === 'number' ? a.created : Date.now()
    };
  }
  function validateAppt(raw) {
    var e = {};
    if (!str(raw.name, 40)) e.name = 'Client ka naam likhein';
    if (str(raw.phone, 20) && !normalizePhone(raw.phone)) e.phone = 'Number sahi nahi (03XX XXXXXXX), ya khaali chhor dein';
    if (!parseDate(raw.date)) e.date = 'Din chunein';
    var t = typeof raw.time === 'number' ? raw.time : parseTime(raw.time);
    if (t == null) e.time = 'Time likhein';
    var services = (Array.isArray(raw.services) ? raw.services : []).filter(Boolean);
    if (!services.length) e.services = 'Service chunein';
    if (isNaN(num(raw.price))) e.price = 'Qeemat sahi nahi';
    var ok = !Object.keys(e).length;
    return { ok: ok, errors: e, appt: ok ? cleanAppt(raw) : null };
  }
  function active(a) { return a.status !== 'cancelled' && a.status !== 'noshow'; }
  function clashes(appts, a) {
    if (!active(a)) return [];
    return appts.filter(function (o) {
      return o.id !== a.id && o.date === a.date && active(o) && o.time < a.time + a.mins && a.time < o.time + o.mins;
    });
  }
  function forDay(appts, date) {
    return appts.filter(function (a) { return a.date === date; }).sort(function (x, y) { return x.time - y.time || x.created - y.created; });
  }
  function daySummary(appts, date) {
    var list = forDay(appts, date), r = { total: 0, done: 0, waiting: 0, noshow: 0, cancelled: 0, expected: 0, earned: 0 };
    list.forEach(function (a) {
      if (a.status === 'cancelled') { r.cancelled++; return; }
      if (a.status === 'noshow') { r.noshow++; return; }
      r.total++; r.expected += a.price;
      if (a.status === 'done') { r.done++; r.earned += a.price; } else r.waiting++;
    });
    return r;
  }
  function confirmText(s, a, today) {
    return ['Assalam o Alaikum ' + a.name + '!',
      '*' + (s.name || 'Salon') + '* mein aap ki appointment confirm hai ✅',
      a.services.join(', ') + (a.price ? ' · ' + money(a.price) : ''),
      dayLabel(a.date, today) + ', ' + timeLabel(a.time)].concat(s.area ? ['Pata: ' + s.area] : [])
      .concat(['Agar na aa sakein to pehle bata dein. Shukriya!']).join('\n');
  }
  function reminderText(s, a, today) {
    var when = a.date === today ? 'aaj' : a.date === addDays(today, 1) ? 'kal' : dayLabel(a.date);
    return ['Assalam o Alaikum ' + a.name + '!',
      'Yaad-dehani: ' + when + ' ' + timeLabel(a.time) + ' par *' + (s.name || 'Salon') + '* mein aap ki appointment hai (' + a.services.join(', ') + ').']
      .concat(s.area ? ['Pata: ' + s.area] : [])
      .concat(['Time change karna ho to bata dein. Shukriya!']).join('\n');
  }
  function otherTimeText(s, a, freeTimes) {
    var opts = (freeTimes || []).slice().sort(function (x, y) { return Math.abs(x - a.time) - Math.abs(y - a.time) || x - y; })
      .slice(0, 3).sort(function (x, y) { return x - y; }).map(timeLabel);
    return ['Assalam o Alaikum ' + a.name + '!',
      'Maazrat, ' + dayLabel(a.date) + ' ' + timeLabel(a.time) + ' par *' + (s.name || 'Salon') + '* mein jagah nahi hai.',
      opts.length ? 'Yeh time khali hain: ' + opts.join(', ') + '. Kaunsa theek rahega?' : 'Kya koi aur din theek rahega?'].join('\n');
  }
  /* Free start times on that day for a job of a.mins, skipping clashes with other bookings. */
  function freeTimes(s, appts, a, now) {
    return slots(s, a.date, a.mins, now).filter(function (t) {
      return !clashes(appts, { id: a.id, date: a.date, time: t, mins: a.mins, status: 'booked' }).length;
    });
  }

  /* ---------- state, backup, csv ---------- */
  function cleanState(raw) {
    raw = raw || {};
    var s = cleanSalon(raw.salon);
    if (s.open == null) s.open = 660;
    if (s.close == null) s.close = 1260;
    var seen = {};
    var appts = (Array.isArray(raw.appts) ? raw.appts : []).map(cleanAppt).filter(function (a) {
      if (!a || seen[a.id]) return false; seen[a.id] = 1; return true;
    });
    return { salon: s, appts: appts };
  }
  function backupText(state, now) { return JSON.stringify({ app: 'baari', version: 1, saved: (now || new Date()).toISOString(), salon: state.salon, appts: state.appts }); }
  function parseBackup(text) {
    try {
      var o = JSON.parse(text);
      if (!o || o.app !== 'baari' || !Array.isArray(o.appts)) return null;
      return cleanState(o);
    } catch (e) { return null; }
  }
  function cell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(appts) {
    var rows = [['Date', 'Time', 'Client', 'Phone', 'Services', 'Price', 'Minutes', 'Status', 'Note']];
    appts.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.time - b.time; }).forEach(function (a) {
      rows.push([a.date, timeLabel(a.time), a.name, a.phone ? prettyPhone(a.phone) : '', a.services.join('; '), a.price, a.mins, a.status, a.note]);
    });
    return rows.map(function (r) { return r.map(cell).join(','); }).join('\n');
  }

  return {
    LIVE_URL: LIVE_URL, DAYS: DAYS, BOOK_DAYS: BOOK_DAYS, STATUSES: STATUSES,
    str: str, num: num, money: money, normalizePhone: normalizePhone, prettyPhone: prettyPhone, waLink: waLink, uid: uid,
    parseTime: parseTime, timeInput: timeInput, timeLabel: timeLabel, dateKey: dateKey, parseDate: parseDate, addDays: addDays,
    weekday: weekday, dayLabel: dayLabel, dayShort: dayShort,
    cleanSalon: cleanSalon, validateSalon: validateSalon, encodeSalon: encodeSalon, decodeSalon: decodeSalon, salonLink: salonLink, parseHash: parseHash,
    bookableDays: bookableDays, slots: slots, pick: pick,
    validateBooking: validateBooking, encodeBooking: encodeBooking, decodeBooking: decodeBooking, bookingMessage: bookingMessage,
    cleanAppt: cleanAppt, validateAppt: validateAppt, clashes: clashes, forDay: forDay, daySummary: daySummary,
    confirmText: confirmText, reminderText: reminderText, otherTimeText: otherTimeText, freeTimes: freeTimes,
    cleanState: cleanState, backupText: backupText, parseBackup: parseBackup, csv: csv
  };
});
