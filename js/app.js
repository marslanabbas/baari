/* Baari UI. User text always goes in through textContent. */
(function () {
  'use strict';
  var C = window.BaariCore;
  var KEY = 'baari.v1', DEMO_KEY = 'baari.demo', BACKUP_KEY = 'baari.lastBackup';
  var DEMO_PHONE = '923000000000';
  var ST = { booked: 'Request', confirmed: 'Confirmed', done: 'Ho gaya', noshow: 'Nahi aaya', cancelled: 'Cancel' };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function h(tag, a, kids) {
    var el = document.createElement(tag);
    if (a) Object.keys(a).forEach(function (k) {
      var v = a[k]; if (v == null || v === false) return;
      if (k === 'text') el.textContent = v; else if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  var tt; function toast(m) { var t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 2800); }
  function oldCopy(text) { var ta = h('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) {} ta.remove(); }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(function () { oldCopy(text); });
    oldCopy(text); return Promise.resolve();
  }
  function openUrl(u) { var w = window.open(u, '_blank', 'noopener'); if (!w) location.href = u; }
  /* Message a client: WhatsApp if we have the number, otherwise copy the text. */
  function sendTo(phone, text) {
    if (phone) { openUrl(C.waLink(phone, text)); return true; }
    copy(text).then(function () { toast('Number nahi hai: message copy ho gaya, WhatsApp mein paste karein.'); });
    return false;
  }
  function errs(map, e) { Object.keys(map).forEach(function (k) { $(map[k]).textContent = e[k] || ''; }); }

  /* ---------- state ---------- */
  var state, now = new Date(), today = C.dateKey(now), selDay = today, pendingImport = null, importCode = null;
  function load() { try { state = C.cleanState(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { state = C.cleanState(null); } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Save nahi hua: phone ki storage full ho sakti hai.'); } }
  function isDemo() { return localStorage.getItem(DEMO_KEY) === '1'; }
  function salonOk() { return C.validateSalon(state.salon).ok; }
  function hasSetup() { return !!state.salon.name || state.appts.length > 0; }
  function appt(id) { return state.appts.filter(function (a) { return a.id === id; })[0]; }

  /* ---------- routing ---------- */
  function show(id) {
    ['welcome', 'app', 'book', 'booked', 'badLink'].forEach(function (x) { $('#' + x).hidden = x !== id; });
    var client = id === 'book' || id === 'booked' || id === 'badLink';
    $('.top').hidden = client; $('#foot').hidden = client || id === 'welcome';
    $('#demoBar').hidden = client || !isDemo();
  }
  function route() {
    var hs = C.parseHash(location.hash);
    if (hs && hs.kind === 's') return startBooking(hs.code);
    renderOwner();
    if (hs && hs.kind === 'b') openImport(hs.code);
  }
  function clearHash() { history.replaceState(null, '', location.pathname + location.search); }

  /* ================= OWNER ================= */
  function renderOwner() {
    var setup = hasSetup();
    show(setup ? 'app' : 'welcome');
    document.title = 'Baari — Free salon booking link + appointment diary';
    $('#salonName').textContent = state.salon.name || 'Salon booking, WhatsApp par';
    if (!setup) return;
    // link card
    var ok = salonOk(), link = ok ? C.salonLink(state.salon) : '';
    $('#lcUrl').textContent = ok ? link : 'Link ke liye Settings mein salon ki detail poori karein.';
    $('#lcOpen').href = ok ? link : '#';
    $('#lcCopy').disabled = $('#lcShare').disabled = !ok; $('#lcOpen').hidden = !ok;
    renderDays(); renderDay();
  }
  function renderDays() {
    var box = $('#days'); box.textContent = '';
    for (var i = -2; i < 14; i++) {
      var k = C.addDays(today, i), d = C.dayShort(k), n = C.daySummary(state.appts, k).total;
      var off = state.salon.off.indexOf(C.weekday(k)) >= 0;
      box.appendChild(h('button', { type: 'button', role: 'tab', class: 'day' + (k === today ? ' today' : '') + (off ? ' off' : ''), 'aria-selected': k === selDay ? 'true' : 'false',
        'aria-label': C.dayLabel(k, today) + (n ? ', ' + n + ' appointments' : ''), 'data-day': k,
        onclick: function () { selDay = this.getAttribute('data-day'); renderDays(); renderDay(); } },
        [h('small', { text: k === today ? 'Aaj' : d.day }), h('b', { text: String(d.date) }), n ? h('span', { class: 'cnt', text: String(n) }) : null]));
    }
    var sel = $('.day[aria-selected="true"]', box);
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function renderDay() {
    var s = C.daySummary(state.appts, selDay), off = state.salon.off.indexOf(C.weekday(selDay)) >= 0;
    $('#dLabel').textContent = C.dayLabel(selDay, today);
    $('#dCount').textContent = s.total; $('#dCountL').textContent = s.total === 1 ? 'appointment' : 'appointments';
    $('#dExpected').textContent = C.money(s.expected); $('#dDone').textContent = s.done + ' / ' + s.total; $('#dEarned').textContent = C.money(s.earned);
    var notes = [];
    if (off) notes.push('Chhutti ka din');
    if (s.noshow) notes.push(s.noshow + ' nahi aaye');
    if (s.cancelled) notes.push(s.cancelled + ' cancel');
    $('#dNote').textContent = notes.join(' · ');
    var kal = C.addDays(today, 1);
    $('#remindKal').disabled = !reminderList(kal).length;

    var list = $('#list'), rows = C.forDay(state.appts, selDay);
    list.textContent = ''; $('#empty').hidden = rows.length > 0;
    rows.forEach(function (a) { list.appendChild(itemEl(a)); });
  }
  function itemEl(a) {
    var clash = C.clashes(state.appts, a).length > 0, dim = a.status === 'cancelled' || a.status === 'noshow';
    var acts = null;
    if (a.status === 'booked' || a.status === 'confirmed') {
      acts = h('div', { class: 'i-acts' }, [
        a.status === 'booked'
          ? h('button', { type: 'button', class: 'btn wa', text: 'Confirm bhejein', onclick: function (e) { e.stopPropagation(); confirmAppt(a); } })
          : h('button', { type: 'button', class: 'btn wa', text: 'Reminder', onclick: function (e) { e.stopPropagation(); sendTo(a.phone, C.reminderText(state.salon, a, today)); } }),
        h('button', { type: 'button', class: 'btn donebtn', text: '✓ Ho gaya', onclick: function (e) { e.stopPropagation(); setStatus(a, 'done'); } })
      ]);
    }
    return h('li', { class: 'item st-' + a.status + (dim ? ' dim' : ''), tabindex: '0', onclick: function () { openAppt(a); },
      onkeydown: function (e) { if (e.key === 'Enter') openAppt(a); } }, [
      h('div', { class: 'i-time' }, [h('b', { text: C.timeLabel(a.time).replace(' ', '\u00a0') }), h('span', { text: a.mins + ' min' })]),
      h('p', { class: 'i-name', text: a.name }),
      h('div', { class: 'i-right' }, [h('span', { class: 'i-amt', text: C.money(a.price) }),
        h('span', { class: 'chip ' + (clash ? 'clash' : a.status), text: clash ? '⚠ Takraav' : ST[a.status] })]),
      h('p', { class: 'i-sub', text: a.services.join(', ') + (a.src === 'link' ? ' · link se' : '') }),
      acts
    ]);
  }
  function confirmAppt(a) {
    sendTo(a.phone, C.confirmText(state.salon, a, today));
    a.status = 'confirmed'; save(); renderOwner();
  }
  function setStatus(a, st) { a.status = st; save(); renderOwner(); toast(a.name + ': ' + ST[st]); }

  /* ---------- link card ---------- */
  $('#lcCopy').addEventListener('click', function () { copy(C.salonLink(state.salon)).then(function () { toast('Link copy ho gaya! Instagram bio mein paste karein.'); }); });
  $('#lcShare').addEventListener('click', function () {
    openUrl('https://wa.me/?text=' + encodeURIComponent('Ab ' + state.salon.name + ' mein appointment online book karein 💅\n' + C.salonLink(state.salon)));
  });

  /* ---------- reminders for tomorrow ---------- */
  function reminderList(day) { return C.forDay(state.appts, day).filter(function (a) { return a.status === 'booked' || a.status === 'confirmed'; }); }
  $('#remindKal').addEventListener('click', function () {
    var kal = C.addDays(today, 1), ul = $('#qList'); ul.textContent = '';
    reminderList(kal).forEach(function (a) {
      var li = h('li', null, [
        h('div', { class: 'q-t' }, [h('b', { text: C.timeLabel(a.time) + ' · ' + a.name }), h('span', { class: 'small', text: a.services.join(', ') })]),
        h('button', { type: 'button', class: 'btn sm ' + (a.phone ? 'wa' : 'ghost'), text: a.phone ? 'Bhejein' : 'Copy', onclick: function () {
          sendTo(a.phone, C.reminderText(state.salon, a, today)); li.classList.add('sent'); } })
      ]);
      ul.appendChild(li);
    });
    $('#dlgQueue').showModal();
  });

  /* ---------- appointment sheet ---------- */
  var editing = null;
  function priceMap() { var m = {}; state.salon.services.forEach(function (s) { if (s.name) m[s.name] = s; }); return m; }
  function openAppt(a) {
    editing = a || null;
    var f = $('#fAppt'), m = priceMap();
    $('#apTitle').textContent = a ? a.name : 'Nayi appointment';
    f.name.value = a ? a.name : ''; f.phone.value = a && a.phone ? C.prettyPhone(a.phone) : '';
    f.date.value = a ? a.date : selDay;
    f.time.value = a ? C.timeInput(a.time) : '';
    f.price.value = a ? a.price : ''; f.mins.value = a ? a.mins : '';
    f.note.value = a ? a.note : '';
    var names = Object.keys(m);
    (a ? a.services : []).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
    var box = $('#aServices'); box.textContent = '';
    names.forEach(function (n) {
      var s = m[n];
      box.appendChild(h('label', null, [
        h('input', { type: 'checkbox', value: n, checked: a && a.services.indexOf(n) >= 0, onchange: recalc }),
        h('span', { class: 'box', text: '✓', 'aria-hidden': 'true' }),
        h('span', null, [h('span', { class: 's-n', text: n }), s ? h('span', { class: 's-m', text: s.mins + ' min' }) : null]),
        h('span', { class: 's-p', text: s ? C.money(s.price) : '' })
      ]));
    });
    if (!names.length) box.appendChild(h('p', { class: 'small', text: 'Pehle Settings mein services likhein.' }));
    $('#apMore').hidden = !a;
    if (a) {
      var row = $('#apStatus'); row.textContent = '';
      ['confirmed', 'done', 'noshow', 'cancelled', 'booked'].forEach(function (st) {
        row.appendChild(h('button', { type: 'button', class: 'btn sm ' + (a.status === st ? '' : 'ghost'), text: ST[st], 'aria-pressed': a.status === st ? 'true' : 'false',
          onclick: function () { setStatus(a, st); $('#dlgAppt').close(); } }));
      });
    }
    errs({ name: '#aName', phone: '#aPhone', services: '#aServicesErr', price: '#aPrice' }, {}); $('#aWhen').textContent = '';
    checkClash();
    $('#dlgAppt').showModal();
  }
  function checked() { return $$('#aServices input:checked').map(function (i) { return i.value; }); }
  function recalc() {
    var m = priceMap(), f = $('#fAppt'), p = 0, t = 0;
    checked().forEach(function (n) { if (m[n]) { p += m[n].price; t += m[n].mins; } });
    if (p || t) { f.price.value = p; f.mins.value = t; }
    checkClash();
  }
  function formAppt() {
    var f = $('#fAppt');
    return { id: editing ? editing.id : undefined, name: f.name.value, phone: f.phone.value, date: f.date.value, time: f.time.value,
      services: checked(), price: f.price.value || 0, mins: f.mins.value || 30, note: f.note.value,
      status: editing ? editing.status : 'confirmed', src: editing ? editing.src : 'manual', created: editing ? editing.created : undefined };
  }
  function checkClash() {
    var a = C.cleanAppt(formAppt()), w = $('#aClash');
    var c = a ? C.clashes(state.appts, a) : [];
    w.hidden = !c.length;
    w.textContent = c.length ? '⚠ Is time par pehle se: ' + c.map(function (o) { return C.timeLabel(o.time) + ' ' + o.name; }).join(', ') : '';
  }
  ['date', 'time', 'mins'].forEach(function (n) { $('#fAppt')[n].addEventListener('input', checkClash); });
  $('#fAppt').addEventListener('submit', function (e) {
    e.preventDefault();
    var r = C.validateAppt(formAppt());
    errs({ name: '#aName', phone: '#aPhone', services: '#aServicesErr', price: '#aPrice' }, r.errors);
    $('#aWhen').textContent = r.errors.date || r.errors.time || '';
    if (!r.ok) return;
    if (editing) { var i = state.appts.indexOf(editing); state.appts[i] = r.appt; } else state.appts.push(r.appt);
    selDay = r.appt.date; save(); $('#dlgAppt').close(); renderOwner();
    toast(editing ? 'Appointment update ho gayi' : 'Appointment save ho gayi');
  });
  $('#apDelete').addEventListener('click', function () {
    if (!editing || !confirm(editing.name + ' ki appointment delete karein?')) return;
    state.appts = state.appts.filter(function (a) { return a !== editing; }); save(); $('#dlgAppt').close(); renderOwner(); toast('Delete ho gayi');
  });
  $('#addAppt').addEventListener('click', function () { openAppt(null); });

  /* ---------- import a booking from the WhatsApp link ---------- */
  function openImport(code) {
    var a = C.decodeBooking(code), card = $('#imCard'), warn = $('#imWarn');
    card.textContent = ''; warn.hidden = true;
    if (!a) { clearHash(); toast('Booking link poora nahi hai.'); return; }
    pendingImport = a; clearHash();
    card.appendChild(h('p', { class: 'im-who', text: a.name }));
    card.appendChild(h('p', { text: a.services.join(', ') + ' · ' + C.money(a.price) }));
    card.appendChild(h('p', { text: C.dayLabel(a.date, today) + ', ' + C.timeLabel(a.time) + ' (' + a.mins + ' min)' }));
    if (a.phone) card.appendChild(h('p', { class: 'small', text: C.prettyPhone(a.phone) }));
    if (a.note) card.appendChild(h('p', { class: 'small', text: 'Note: ' + a.note }));
    var notes = [], exists = !!appt(a.id), setup = hasSetup();
    importCode = setup ? null : code;
    $('#imSetup').hidden = setup;
    if (!setup) notes.push('Yeh link salon ki diary ke liye hai. Agar aap client hain to kuch nahi karna: salon WhatsApp par confirm karega.');
    else if (exists) notes.push('Yeh booking pehle se diary mein hai.');
    else {
      if (state.salon.name && a.salonName && a.salonName !== state.salon.name) notes.push('Yeh booking "' + a.salonName + '" ke liye thi.');
      if (a.date < today) notes.push('Yeh din guzar chuka hai.');
      var c = C.clashes(state.appts, a);
      if (c.length) notes.push('Is time par pehle se: ' + c.map(function (o) { return C.timeLabel(o.time) + ' ' + o.name; }).join(', '));
      $('#imOther').hidden = !c.length;
    }
    if (notes.length) { warn.textContent = '⚠ ' + notes.join(' '); warn.hidden = false; }
    $('#imAdd').hidden = $('#imOnly').hidden = exists || !setup;
    if (exists || !setup) $('#imOther').hidden = true;
    $('#dlgImport').showModal();
  }
  function doImport(status) {
    var a = pendingImport; if (!a) return;
    delete a.salonName; a.status = status; a.created = Date.now();
    state.appts.push(a); selDay = a.date; save();
    if (status === 'confirmed') sendTo(a.phone, C.confirmText(state.salon, a, today));
    $('#dlgImport').close(); renderOwner(); toast(a.name + ' diary mein add ho gayi');
  }
  $('#imAdd').addEventListener('click', function () { doImport('confirmed'); });
  $('#imOnly').addEventListener('click', function () { doImport('booked'); });
  $('#imSetup').addEventListener('click', function () { $('#dlgImport').close(); openSettings(); });
  $('#imOther').addEventListener('click', function () {
    var a = pendingImport; if (!a) return;
    sendTo(a.phone, C.otherTimeText(state.salon, a, C.freeTimes(state.salon, state.appts, a, now)));
  });
  $('#dlgImport').addEventListener('close', function () { pendingImport = null; });

  /* ---------- salon settings ---------- */
  function svcRow(s) {
    return h('div', { class: 'se-row' }, [
      h('input', { 'aria-label': 'Service ka naam', class: 'sv-n', maxlength: '40', placeholder: 'Masalan: Facial', value: s ? s.name : '' }),
      h('input', { 'aria-label': 'Qeemat (Rs)', class: 'sv-p', inputmode: 'numeric', placeholder: '1500', value: s ? String(s.price) : '' }),
      h('input', { 'aria-label': 'Minute', class: 'sv-m', inputmode: 'numeric', placeholder: '30', value: s ? String(s.mins) : '' }),
      h('button', { type: 'button', class: 'del', 'aria-label': 'Service hatayein', text: '×', onclick: function () { this.parentNode.remove(); } })
    ]);
  }
  function openSettings() {
    var f = $('#fSalon'), s = state.salon;
    f.name.value = s.name; f.whatsapp.value = s.whatsapp ? (C.normalizePhone(s.whatsapp) ? C.prettyPhone(C.normalizePhone(s.whatsapp)) : s.whatsapp) : '';
    f.area.value = s.area; f.note.value = s.note; f.step.value = String(s.step);
    f.open.value = C.timeInput(s.open); f.close.value = C.timeInput(s.close);
    var rows = $('#svcRows'); rows.textContent = '';
    (s.services.length ? s.services : [null, null, null]).forEach(function (x) { rows.appendChild(svcRow(x)); });
    var od = $('#offDays'); od.textContent = '';
    C.DAYS.forEach(function (d, i) {
      od.appendChild(h('label', { class: 'm' }, [h('input', { type: 'checkbox', value: String(i), checked: s.off.indexOf(i) >= 0 }), h('span', { text: d })]));
    });
    var lb = localStorage.getItem(BACKUP_KEY);
    $('#lastBackup').textContent = lb ? 'Aakhri backup: ' + new Date(lb).toLocaleDateString('en-GB') + '. Diary sirf is phone mein hai.' : 'Diary sirf is phone mein hai. Kabhi kabhi backup file save kar lein.';
    $('#backupBox').hidden = !hasSetup();
    errs({ name: '#sName', whatsapp: '#sWhatsapp', services: '#sServices', hours: '#sHours' }, {});
    $('#dlgSalon').showModal();
  }
  $('#addSvc').addEventListener('click', function () { var r = svcRow(null); $('#svcRows').appendChild(r); $('.sv-n', r).focus(); });
  $('#fSalon').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = $('#fSalon');
    var raw = { name: f.name.value, whatsapp: f.whatsapp.value, area: f.area.value, note: f.note.value, step: f.step.value, open: f.open.value, close: f.close.value,
      off: $$('#offDays input:checked').map(function (i) { return +i.value; }),
      services: $$('#svcRows .se-row').map(function (r) { return { name: $('.sv-n', r).value, price: $('.sv-p', r).value, mins: $('.sv-m', r).value || 30 }; }) };
    var r = C.validateSalon(raw);
    errs({ name: '#sName', whatsapp: '#sWhatsapp', services: '#sServices', hours: '#sHours' }, r.errors);
    if (!r.ok) return;
    var first = !state.salon.name;
    state.salon = r.salon; save(); $('#dlgSalon').close(); renderOwner();
    toast(first ? 'Aap ka booking link tayyar hai!' : 'Save ho gaya');
    if (importCode) { var ic = importCode; importCode = null; openImport(ic); }
  });
  $('#openSettings').addEventListener('click', openSettings);
  $('#start').addEventListener('click', openSettings);
  $$('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });

  /* backup / restore / csv / wipe */
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type })), a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  $('#doBackup').addEventListener('click', function () {
    download('baari-backup-' + today + '.json', C.backupText(state), 'application/json');
    localStorage.setItem(BACKUP_KEY, new Date().toISOString()); toast('Backup file download ho gayi');
  });
  $('#doCsv').addEventListener('click', function () { download('baari-appointments-' + today + '.csv', '\ufeff' + C.csv(state.appts), 'text/csv'); });
  $('#doRestore').addEventListener('change', function () {
    var file = this.files && this.files[0], input = this; if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var st = C.parseBackup(String(rd.result)); input.value = '';
      if (!st) { toast('Yeh Baari ki backup file nahi lagti.'); return; }
      if (!confirm('Backup se ' + st.appts.length + ' appointments wapas layein? Abhi wala data badal jayega.')) return;
      state = st; localStorage.removeItem(DEMO_KEY); save(); $('#dlgSalon').close(); renderOwner(); toast('Backup restore ho gaya');
    };
    rd.readAsText(file);
  });
  $('#doWipe').addEventListener('click', function () {
    if (!confirm('Salon ki detail aur saari appointments delete karein? Yeh wapas nahi aayengi.')) return;
    localStorage.removeItem(KEY); localStorage.removeItem(DEMO_KEY); load(); $('#dlgSalon').close(); selDay = today; renderOwner(); toast('Sab delete ho gaya');
  });

  /* ---------- example salon ---------- */
  function demo() {
    var d0 = today, d1 = C.addDays(today, 1), d2 = C.addDays(today, 2);
    var off = (C.weekday(today) + 4) % 7;   // a closed day that isn't today, tomorrow or the day after
    state = C.cleanState({
      salon: { name: 'Glow Beauty Parlour', whatsapp: DEMO_PHONE, area: 'Model Town, Lahore', open: 660, close: 1260, off: [off], step: 30,
        note: 'Sirf ladies. Bridal ke liye advance zaroori.',
        services: [{ name: 'Threading', price: 200, mins: 15 }, { name: 'Haircut', price: 800, mins: 30 }, { name: 'Facial', price: 2500, mins: 60 },
          { name: 'Mehndi (hands)', price: 1500, mins: 45 }, { name: 'Hair colour', price: 4000, mins: 90 }, { name: 'Party makeup', price: 6000, mins: 90 }] },
      appts: [
        { id: 'e1', date: d0, time: 660, mins: 15, price: 200, services: ['Threading'], name: 'Hina Malik', status: 'done' },
        { id: 'e2', date: d0, time: 720, mins: 60, price: 2500, services: ['Facial'], name: 'Ayesha Khan', status: 'done' },
        { id: 'e3', date: d0, time: 780, mins: 30, price: 800, services: ['Haircut'], name: 'Rabia Ali', status: 'noshow' },
        { id: 'e4', date: d0, time: 840, mins: 120, price: 4800, services: ['Haircut', 'Hair colour'], name: 'Sana Tariq', status: 'booked', src: 'link', note: 'Brown shade' },
        { id: 'e5', date: d0, time: 900, mins: 90, price: 6000, services: ['Party makeup'], name: 'Maria Shah', status: 'confirmed' },
        { id: 'e6', date: d0, time: 1050, mins: 45, price: 1500, services: ['Mehndi (hands)'], name: 'Zara Ahmed', status: 'booked', src: 'link' },
        { id: 'e7', date: d1, time: 720, mins: 90, price: 6000, services: ['Party makeup'], name: 'Mahnoor Iqbal', status: 'confirmed', note: 'Bridal trial' },
        { id: 'e8', date: d1, time: 960, mins: 60, price: 2500, services: ['Facial'], name: 'Iqra Butt', status: 'booked', src: 'link' },
        { id: 'e9', date: d2, time: 690, mins: 45, price: 1500, services: ['Mehndi (hands)'], name: 'Fatima Noor', status: 'confirmed' }
      ]
    });
    localStorage.setItem(DEMO_KEY, '1'); save(); selDay = today; renderOwner();
    toast('Example salon: client ke numbers khaali hain, is liye messages copy honge.');
  }
  $('#tryDemo').addEventListener('click', demo);
  $('#clearDemo').addEventListener('click', function () {
    localStorage.removeItem(KEY); localStorage.removeItem(DEMO_KEY); load(); selDay = today; renderOwner(); openSettings();
  });

  /* ================= CLIENT BOOKING PAGE ================= */
  var bs = null, bState = { services: [], date: null, time: null }, lastMsg = '';
  function startBooking(code) {
    bs = C.decodeSalon(code);
    if (!bs) { show('badLink'); return; }
    show('book');
    document.title = bs.name + ' — online booking';
    $('#bName').textContent = bs.name; $('#bInitial').textContent = bs.name.charAt(0).toUpperCase();
    $('#bArea').textContent = bs.area;
    $('#bNote').textContent = bs.note; $('#bNote').hidden = !bs.note;
    var box = $('#bServices'); box.textContent = '';
    bs.services.forEach(function (s, i) {
      box.appendChild(h('label', null, [
        h('input', { type: 'checkbox', value: String(i), onchange: function () {
          bState.services = $$('#bServices input:checked').map(function (x) { return +x.value; }); bState.time = null; renderTimes(); renderTotal(); } }),
        h('span', { class: 'box', text: '✓', 'aria-hidden': 'true' }),
        h('span', null, [h('span', { class: 's-n', text: s.name }), h('span', { class: 's-m', text: s.mins + ' min' })]),
        h('span', { class: 's-p', text: C.money(s.price) })
      ]));
    });
    var days = C.bookableDays(bs, today), dbox = $('#bDays'); dbox.textContent = '';
    bState.date = (days.filter(function (d) { return d.open && C.slots(bs, d.key, 15, now).length; })[0] || {}).key || null;
    days.forEach(function (d) {
      var s = C.dayShort(d.key);
      dbox.appendChild(h('button', { type: 'button', class: 'day', disabled: !d.open, 'data-day': d.key, 'aria-pressed': d.key === bState.date ? 'true' : 'false',
        'aria-label': C.dayLabel(d.key, today) + (d.open ? '' : ', band'),
        onclick: function () { bState.date = this.getAttribute('data-day'); bState.time = null; markDays(); renderTimes(); } },
        [h('small', { text: d.key === today ? 'Aaj' : s.day }), h('b', { text: String(s.date) }), h('small', { text: s.month })]));
    });
    markDays(); renderTimes(); renderTotal();
  }
  function markDays() { $$('#bDays .day').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-day') === bState.date ? 'true' : 'false'); }); }
  function renderTimes() {
    var p = C.pick(bs, bState.services), box = $('#bTimes'); box.textContent = '';
    var list = bState.date && p.mins ? C.slots(bs, bState.date, p.mins, now) : [];
    $('#bTimesHint').textContent = !p.mins ? 'Pehle service chunein.' : !bState.date ? 'Din chunein.' : list.length ? '' : 'Is din koi time khali nahi. Doosra din chunein.';
    list.forEach(function (t) {
      box.appendChild(h('button', { type: 'button', text: C.timeLabel(t), 'aria-pressed': t === bState.time ? 'true' : 'false',
        onclick: function () { bState.time = t; $$('#bTimes button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); this.setAttribute('aria-pressed', 'true'); $('#eTime').textContent = ''; } }));
    });
  }
  function renderTotal() {
    var p = C.pick(bs, bState.services);
    $('#bTotal').textContent = C.money(p.price);
    $('#bMins').textContent = p.names.length ? p.names.length + ' service · ' + p.mins + ' min' : 'Service chunein';
  }
  $('#fBook').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = $('#fBook');
    var b = { services: bState.services, date: bState.date, time: bState.time, name: f.name.value, phone: f.phone.value, note: f.note.value, id: C.uid() };
    var r = C.validateBooking(bs, b, new Date());
    errs({ services: '#eServices', date: '#eDate', time: '#eTime', name: '#eName', phone: '#ePhone' }, r.errors);
    if (!r.ok) { var first = $('.err:not(:empty)', f); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    lastMsg = C.bookingMessage(bs, b);
    var demoSalon = bs.whatsapp === DEMO_PHONE;
    $('#bookedText').textContent = demoSalon
      ? 'Yeh example salon hai, is liye WhatsApp nahi khula. Asli salon ke link par yeh request salon ke WhatsApp par jayegi.'
      : 'WhatsApp mein message tayyar hai: Send daba dein. ' + bs.name + ' aap ko confirm karega.';
    $('#bAgain').hidden = demoSalon;
    show('booked'); window.scrollTo(0, 0);
    if (!demoSalon) openUrl(C.waLink(bs.whatsapp, lastMsg));
  });
  $('#bAgain').addEventListener('click', function () { openUrl(C.waLink(bs.whatsapp, lastMsg)); });
  $('#bBack').addEventListener('click', function () { show('book'); });

  /* ---------- go ---------- */
  load();
  window.addEventListener('hashchange', function () { now = new Date(); today = C.dateKey(now); route(); });
  route();
})();
