/* personnel-calendar.js
 * มุมมองปฏิทินรายวัน/รายเดือน สำหรับรายงานสถานะกำลังพล
 * ใช้ข้อมูลจาก Apps Script (raw = {data, employees}) โดยไม่พึ่งไลบรารีภายนอก
 * หมายเหตุสำคัญเรื่องวันที่: Sheets ส่งปีเป็น พ.ศ. ที่เวลา 17:00Z
 *   -> ต้องลบ 543 จากปี แล้วบวก 7 ชั่วโมง จึงได้วันที่ ค.ศ. ที่ถูกต้อง
 *   แถวที่บันทึกเป็นข้อความ 'วัน/เดือน/ปี พ.ศ.' (เช่น '8/12/2569') ก็อ่านได้เช่นกัน
 */
(function (global) {
  'use strict';

  var TYPES = {
    'ลาพักผ่อน':  '#2e7d32',
    'ลากิจ':      '#1565c0',
    'ลาป่วย':     '#c62828',
    'ขออนุญาต':   '#f9a825',
    'มาสาย':      '#6a1b9a'
  };
  var DEFAULT_COLOR = '#607d8b';
  var MN = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  var DN = ['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'];
  var RANK = /^(?:พ\.อ\.อ\.|พ\.อ\.ท\.|พ\.อ\.ต\.|จ\.อ\.อ\.|จ\.อ\.ท\.|จ\.อ\.ต\.|จ\.อ\.|จ\.ท\.|จ\.ต\.|น\.อ\.|น\.ท\.|น\.ต\.|ร\.อ\.|ร\.ท\.|ร\.ต\.|น\.ส\.|นาย|นาง|หญิง)\s*/;

  // แปลงสตริงวันที่ พ.ศ. -> Date (ค.ศ.) เที่ยงวันตามเวลาท้องถิ่น
  function parseBE(s) {
    if (!s) return null;
    // รูปแบบข้อความ 'วัน/เดือน/ปี' (พ.ศ. หรือ ค.ศ.) เช่น '8/12/2569' ที่ชีตส่งมาเป็นข้อความ
    var t = String(s).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (t) {
      var yy = parseInt(t[3], 10); if (yy > 2400) yy -= 543;
      var dt = new Date(yy, parseInt(t[2], 10) - 1, parseInt(t[1], 10), 12, 0, 0, 0);
      return (dt.getDate() === parseInt(t[1], 10)) ? dt : null;
    }
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})T/);
    if (!m) { var d = new Date(s); return isNaN(d) ? null : d; }
    var y = parseInt(m[1], 10) - 543;
    var mo = parseInt(m[2], 10) - 1;
    var da = parseInt(m[3], 10) + 1; // +7h ที่ 17:00Z ดันข้ามไปวันถัดไปตามเวลาไทย
    return new Date(y, mo, da, 12, 0, 0, 0);
  }
  // today: รับได้ทั้ง Date, 'YYYY-MM-DD' หรือสตริง 17:00Z (พ.ศ.) แบบเดียวกับชีต
  function parseToday(v) {
    if (!v) return new Date();
    if (v instanceof Date) return v;
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) { var d = new Date(v); return isNaN(d) ? new Date() : d; }
    var y = parseInt(m[1], 10); if (y > 2400) y -= 543;
    return new Date(y, parseInt(m[2], 10) - 1, parseInt(m[3], 10), 12, 0, 0, 0);
  }
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function isWeekend(d) { var w = d.getDate ? d.getDay() : d; return w === 0 || w === 6; }
  function stripRank(name) {
    var s = String(name || '').trim(), prev;
    do { prev = s; s = s.replace(RANK, '').replace(/\s+/g, ' ').trim(); } while (s !== prev);
    return s;
  }
  function colorOf(t) { return TYPES[t] || DEFAULT_COLOR; }

  function toSet(holidays) {
    var s = {};
    (holidays || []).forEach(function (h) {
      var d = (h instanceof Date) ? h : parseBE(h);
      if (d) s[ymd(d)] = true;
    });
    return s;
  }

  // นับวันทำการ (ไม่รวมเสาร์-อาทิตย์และวันหยุด) จาก start ถึง end แบบรวมปลายทาง
  function workingDays(start, end, holiSet) {
    var n = 0, d = new Date(start);
    while (d <= end) {
      if (!isWeekend(d) && !holiSet[ymd(d)]) n++;
      d.setDate(d.getDate() + 1);
    }
    return n;
  }

  // วันเริ่มปีงบประมาณปัจจุบัน (1 ต.ค.) ตามวันที่ของเครื่อง
  function fiscalYearStart(now) {
    now = now || new Date();
    var y = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    return new Date(y, 9, 1, 0, 0, 0, 0);
  }

  // สร้างดัชนี: วันที่ -> รายการลาของวันนั้น (แตกช่วงลายาวเป็นรายวัน เฉพาะวันทำการ)
  // checkFrom: ตรวจจำนวนวันลาไม่ตรง เฉพาะรายการที่เริ่มลาตั้งแต่วันนี้เป็นต้นไป (ข้อมูลเก่ายังแสดงตามปกติ)
  function buildIndex(raw, holiSet, checkFrom) {
    var index = {};      // 'YYYY-MM-DD' -> [entry,...]
    var mismatch = [];   // รายการที่จำนวนวันกรอกมือ != วันทำการที่คำนวณได้
    var expanded = 0;
    var rows = (raw.data || []).slice(1); // ตัดหัวตาราง
    rows.forEach(function (r, i) {
      var name = stripRank(r[1]);
      var type = r[3];
      var s = parseBE(r[4]);
      var e = parseBE(r[5]) || s;
      var declared = Number(r[6]) || 0;
      if (!name || !s) return;
      var wd = workingDays(s, e, holiSet);
      if (declared && wd && declared !== wd && (!checkFrom || s >= checkFrom)) {
        mismatch.push({ row: i + 2, name: name, type: type, from: ymd(s), to: ymd(e), declared: declared, computed: wd });
      }
      var d = new Date(s);
      while (d <= e) {
        if (!isWeekend(d) && !holiSet[ymd(d)]) {
          var k = ymd(d);
          (index[k] = index[k] || []).push({ name: name, type: type, from: ymd(s), to: ymd(e) });
          expanded++;
        }
        d.setDate(d.getDate() + 1);
      }
    });
    return { index: index, mismatch: mismatch, expanded: expanded };
  }

  function staffCount(raw) {
    var seen = {};
    (raw.employees || []).slice(1).forEach(function (r) {
      var full = r[4] || r[0];
      if (full) seen[stripRank(full)] = true;
    });
    return Object.keys(seen).length;
  }

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  // สร้างดัชนีวันที่ + จำนวนกำลังพลรวม ครั้งเดียว แล้วแชร์ให้ทั้งมุมมองรายเดือนและรายวัน
  function build(raw, holidays) {
    var holiSet = toSet(holidays);
    var built = buildIndex(raw, holiSet, fiscalYearStart());
    return { index: built.index, mismatch: built.mismatch, expanded: built.expanded, total: staffCount(raw), holiSet: holiSet };
  }

  // วาดแผงรายละเอียดของวันเดียว (ใช้ร่วมกันระหว่างมุมมองรายเดือนและแท็บรายวัน)
  function renderDayPanel(panel, built, d, active) {
    panel.innerHTML = '';
    var k = ymd(d);
    var list = built.index[k] || [];
    var keys = Object.keys(active);
    if (keys.length) list = list.filter(function (x) { return active[x.type]; });
    var hd = el('div', 'pcal-panel-head',
      'วัน' + DN[d.getDay()].replace('.', '') + 'ที่ ' + d.getDate() + ' ' + MN[d.getMonth()] + ' ' + (d.getFullYear() + 543) +
      ' · ลา/ไม่อยู่ ' + list.length + ' นาย · คงเหลือ ' + (built.total - list.length) + '/' + built.total);
    panel.appendChild(hd);
    if (!list.length) { panel.appendChild(el('div', 'pcal-empty', 'ไม่มีรายการลาในวันนี้')); return; }
    var tbl = el('table', 'pcal-table');
    var thead = el('tr');
    ['ชื่อ', 'ประเภท', 'ช่วงลา'].forEach(function (h) { thead.appendChild(el('th', null, h)); });
    tbl.appendChild(thead);
    list.forEach(function (x) {
      var tr = el('tr');
      tr.appendChild(el('td', null, x.name));
      var td = el('td'); var dot = el('span', 'pcal-dot'); dot.style.background = colorOf(x.type);
      td.appendChild(dot); td.appendChild(document.createTextNode(x.type)); tr.appendChild(td);
      tr.appendChild(el('td', null, x.from === x.to ? x.from : x.from + ' – ' + x.to));
      tbl.appendChild(tr);
    });
    panel.appendChild(tbl);
  }

  // สร้าง legend คำอธิบายสี ที่คลิกเพื่อกรองประเภทได้ (ใช้ร่วมกันทั้งสองมุมมอง)
  function renderLegend(active, onChange) {
    var legend = el('div', 'pcal-legend');
    Object.keys(TYPES).forEach(function (t) {
      var chip = el('button', 'pcal-chip' + (active[t] ? ' on' : ''));
      var dot = el('span', 'pcal-dot'); dot.style.background = colorOf(t);
      chip.appendChild(dot); chip.appendChild(document.createTextNode(t));
      chip.onclick = function () { if (active[t]) delete active[t]; else active[t] = true; onChange(); };
      legend.appendChild(chip);
    });
    return legend;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }
  function icsDateStr(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function escapeICS(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }

  // สร้างไฟล์ .ics แบบ all-day event ต่อการลาหนึ่งรายการ (DTEND เป็นวันถัดจากวันสุดท้าย ตามสเปก iCalendar)
  function buildICS(raw) {
    var rows = (raw.data || []).slice(1);
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RTAF Telephone Division//Personnel Leave Calendar//TH', 'CALSCALE:GREGORIAN'];
    var now = new Date();
    var stamp = icsDateStr(now) + 'T' + pad2(now.getUTCHours()) + pad2(now.getUTCMinutes()) + pad2(now.getUTCSeconds()) + 'Z';
    rows.forEach(function (r, i) {
      var name = stripRank(r[1]);
      var type = r[3];
      var s = parseBE(r[4]);
      var e = parseBE(r[5]) || s;
      if (!name || !s) return;
      var endExclusive = new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1);
      lines.push('BEGIN:VEVENT');
      lines.push('UID:leave-' + (i + 1) + '-' + icsDateStr(s) + '@rtaf-telephone-division');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + icsDateStr(s));
      lines.push('DTEND;VALUE=DATE:' + icsDateStr(endExclusive));
      lines.push('SUMMARY:' + escapeICS(name + ' - ' + type));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  function downloadICS(raw, filename) {
    var blob = new Blob([buildICS(raw)], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = el('a'); a.href = url; a.download = filename || 'personnel-leave.ics';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function PersonnelCalendar() {}

  PersonnelCalendar.build = build;
  PersonnelCalendar.buildICS = buildICS;
  PersonnelCalendar.downloadICS = downloadICS;

  // มุมมองรายวันแบบเดี่ยว ไม่มีตัวเลือกเดือน/วันในตัวเอง — ควบคุมวันที่จากภายนอกด้วย setDate()
  PersonnelCalendar.mountDay = function (opts) {
    var mount = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
    if (!mount) throw new Error('PersonnelCalendar.mountDay: ไม่พบ mount element');
    var built = opts.built || build(opts.raw, opts.holidays);
    var active = {};
    var current = opts.date || new Date();

    var root = el('div', 'pcal');
    mount.innerHTML = ''; mount.appendChild(root);

    function render() {
      root.innerHTML = '';
      root.appendChild(renderLegend(active, render));
      var panel = el('div', 'pcal-panel');
      root.appendChild(panel);
      renderDayPanel(panel, built, current, active);
    }
    render();
    return { setDate: function (d) { current = d; render(); }, built: built };
  };

  PersonnelCalendar.init = function (opts) {
    var mount = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
    if (!mount) throw new Error('PersonnelCalendar: ไม่พบ mount element');
    var raw = opts.raw;
    var built = opts.built || build(raw, opts.holidays);
    var total = built.total;
    var active = {};                 // ตัวกรองประเภทที่เปิดอยู่ (ว่าง = แสดงทั้งหมด)
    var today = parseToday(opts.today);
    var view = new Date(today.getFullYear(), today.getMonth(), 1);

    var root = el('div', 'pcal');
    mount.innerHTML = '';
    mount.appendChild(root);

    function entriesFor(k) {
      var list = built.index[k] || [];
      var keys = Object.keys(active);
      if (!keys.length) return list;
      return list.filter(function (x) { return active[x.type]; });
    }

    function render() {
      root.innerHTML = '';
      // ---- ส่วนหัว ----
      var head = el('div', 'pcal-head');
      var prev = el('button', 'pcal-nav', '‹');
      var next = el('button', 'pcal-nav', '›');
      var title = el('div', 'pcal-title', 'เดือน ' + MN[view.getMonth()] + ' ' + (view.getFullYear() + 543));
      var todayBtn = el('button', 'pcal-today', 'วันนี้');
      prev.onclick = function () { view.setMonth(view.getMonth() - 1); render(); };
      next.onclick = function () { view.setMonth(view.getMonth() + 1); render(); };
      todayBtn.onclick = function () { view = new Date(today.getFullYear(), today.getMonth(), 1); render(); };
      head.appendChild(prev); head.appendChild(title); head.appendChild(next); head.appendChild(todayBtn);
      root.appendChild(head);

      // ---- คำอธิบายสี (คลิกเพื่อกรอง) ----
      root.appendChild(renderLegend(active, render));

      // ---- คำเตือนข้อมูลไม่สอดคล้อง ----
      if (built.mismatch.length) {
        var warn = el('div', 'pcal-warn', 'พบ ' + built.mismatch.length + ' รายการในปีงบประมาณนี้ที่จำนวนวันลาที่กรอกไม่ตรงกับวันทำการที่คำนวณได้');
        root.appendChild(warn);
      }

      // ---- ตารางเดือน ----
      var grid = el('div', 'pcal-grid');
      DN.forEach(function (n) { grid.appendChild(el('div', 'pcal-dow', n)); });
      var first = new Date(view.getFullYear(), view.getMonth(), 1);
      var startPad = first.getDay();
      var daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      for (var p = 0; p < startPad; p++) grid.appendChild(el('div', 'pcal-cell pad'));
      for (var day = 1; day <= daysInMonth; day++) {
        var d = new Date(view.getFullYear(), view.getMonth(), day);
        var k = ymd(d);
        var cell = el('div', 'pcal-cell');
        if (isWeekend(d)) cell.classList.add('weekend');
        if (built.holiSet[k]) cell.classList.add('holiday');
        if (k === ymd(today)) cell.classList.add('today');
        cell.appendChild(el('div', 'pcal-daynum', String(day)));
        var list = entriesFor(k);
        if (list.length) {
          var bar = el('div', 'pcal-count');
          var pct = total ? Math.round(list.length / total * 100) : 0;
          bar.textContent = list.length + ' นาย (' + pct + '%)';
          if (pct >= 15) bar.classList.add('high');
          cell.appendChild(bar);
          var wrap = el('div', 'pcal-dots');
          list.slice(0, 8).forEach(function (x) {
            var dot = el('span', 'pcal-mini'); dot.style.background = colorOf(x.type); dot.title = x.name + ' · ' + x.type;
            wrap.appendChild(dot);
          });
          cell.appendChild(wrap);
          (function (kk, dd) { cell.onclick = function () { showDay(kk, dd); }; })(k, d);
          cell.classList.add('has');
        }
        grid.appendChild(cell);
      }
      root.appendChild(grid);

      // ---- แผงรายละเอียดรายวัน ----
      var panel = el('div', 'pcal-panel'); panel.id = 'pcal-panel';
      root.appendChild(panel);
      showDay(ymd(today), today);
    }

    function showDay(k, d) {
      var panel = root.querySelector('#pcal-panel');
      if (!panel) return;
      renderDayPanel(panel, built, d, active);
    }

    render();
    return { rerender: render, data: built, total: total };
  };

  global.PersonnelCalendar = PersonnelCalendar;
})(window);
