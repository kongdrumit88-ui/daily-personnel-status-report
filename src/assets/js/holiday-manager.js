/* holiday-manager.js — แผงจัดการวันหยุดราชการ (เพิ่ม/ลบ/ดาวน์โหลด) โดยไม่ต้องพึ่ง backend
 * รายการฐานมาจาก holidays.js (RTAF_HOLIDAYS_RAW) ส่วนที่ผู้ใช้เพิ่ม/ลบเองเก็บใน localStorage
 * ของเบราว์เซอร์เครื่องนั้น ๆ เท่านั้น — ต้องกด "ดาวน์โหลดไฟล์ holidays.js" แล้วนำไป commit
 * เข้าเรโป (แทนที่ src/assets/js/holidays.js เดิม) ถึงจะมีผลถาวรกับทุกคนที่เข้าเว็บ
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'rtaf_holidays_overrides_v1';
  var MN = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function loadOverrides() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var v = raw ? JSON.parse(raw) : null;
      return { added: (v && v.added) || [], removed: (v && v.removed) || [] };
    } catch (e) { return { added: [], removed: [] }; }
  }
  function saveOverrides(ov) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ov));
    global.dispatchEvent(new CustomEvent('rtaf-holidays-changed'));
  }

  function baseList() {
    return (global.RTAF_HOLIDAYS_INFO || []).map(function (h) {
      return { ymdKey: ymd(h.date), date: h.date, name: h.name, custom: false };
    });
  }

  // รายการที่ใช้งานจริง (ฐาน - ที่ถูกลบ + ที่เพิ่มเอง) เรียงตามวันที่
  function getEffective() {
    var ov = loadOverrides();
    var removedSet = {}; ov.removed.forEach(function (k) { removedSet[k] = true; });
    var list = baseList().filter(function (h) { return !removedSet[h.ymdKey]; });
    var addedKeys = {};
    ov.added.forEach(function (a) {
      var d = new Date(a.y, a.m - 1, a.d, 12, 0, 0, 0);
      var k = ymd(d);
      addedKeys[k] = true;
      list = list.filter(function (h) { return h.ymdKey !== k; }); // เพิ่มเอง ทับของฐานถ้าวันที่ซ้ำ
      list.push({ ymdKey: k, date: d, name: a.name, custom: true });
    });
    list.sort(function (a, b) { return a.date - b.date; });
    return list;
  }

  function getDatesForCalendar() {
    return getEffective().map(function (h) { return h.date; });
  }

  function addHoliday(dateStr, name) {
    var m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || !name) return false;
    var ov = loadOverrides();
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    ov.added = ov.added.filter(function (a) { return !(a.y === y && a.m === mo && a.d === d); });
    ov.added.push({ y: y, m: mo, d: d, name: name });
    saveOverrides(ov);
    return true;
  }

  function removeHoliday(entry) {
    var ov = loadOverrides();
    if (entry.custom) {
      var d = entry.date;
      ov.added = ov.added.filter(function (a) { return !(a.y === d.getFullYear() && a.m === d.getMonth() + 1 && a.d === d.getDate()); });
    } else {
      if (ov.removed.indexOf(entry.ymdKey) === -1) ov.removed.push(entry.ymdKey);
    }
    saveOverrides(ov);
  }

  function resetOverrides() {
    localStorage.removeItem(STORAGE_KEY);
    global.dispatchEvent(new CustomEvent('rtaf-holidays-changed'));
  }

  function exportJS() {
    var list = getEffective();
    var lines = list.map(function (h) {
      var by = h.date.getFullYear() + 543;
      return '    [' + by + ', ' + (h.date.getMonth() + 1) + ', ' + h.date.getDate() + ', ' + JSON.stringify(h.name) + '],';
    });
    var src = '/* holidays.js — วันหยุดราชการไทย (ดาวน์โหลดจากแผงจัดการวันหยุดในเว็บ เมื่อ ' + new Date().toLocaleDateString('th-TH') + ') */\n' +
      '(function (global) {\n' +
      "  'use strict';\n\n" +
      '  // [ปี พ.ศ., เดือน(1-12), วัน, ชื่อวันหยุด]\n' +
      '  var RAW = [\n' + lines.join('\n') + '\n  ];\n\n' +
      '  global.RTAF_HOLIDAYS_RAW = RAW;\n' +
      '  global.RTAF_HOLIDAYS_INFO = RAW.map(function (r) {\n' +
      '    return { date: new Date(r[0] - 543, r[1] - 1, r[2], 12, 0, 0, 0), name: r[3] };\n' +
      '  });\n' +
      '  global.RTAF_HOLIDAYS = global.RTAF_HOLIDAYS_INFO.map(function (h) { return h.date; });\n' +
      '})(window);\n';
    var blob = new Blob([src], { type: 'text/javascript;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'holidays.js';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  function renderPanel(root) {
    root.innerHTML = '';
    var ov = loadOverrides();
    var list = getEffective();

    root.appendChild(el('div', 'hm-hint',
      'รายการนี้ใช้คำนวณวันทำการในปฏิทิน (ไม่นับวันหยุดราชการเป็นวันลา) การแก้ไขที่นี่จะ ' +
      'บันทึกไว้ในเบราว์เซอร์นี้ก่อน — ต้องกด "ดาวน์โหลดไฟล์ holidays.js" แล้วนำไป commit เข้าเรโป ' +
      'จึงจะมีผลถาวรกับทุกคนที่เข้าเว็บ (ดูรายละเอียดที่ docs/holiday-management.md)'));

    if (ov.added.length || ov.removed.length) {
      var note = el('div', 'hm-note', 'มีการแก้ไข ' + ov.added.length + ' รายการเพิ่ม / ' + ov.removed.length + ' รายการลบ ที่บันทึกไว้ในเบราว์เซอร์นี้เท่านั้น — กด "ดาวน์โหลดไฟล์ holidays.js" แล้วนำไป commit เพื่อให้มีผลถาวรกับทุกคน');
      root.appendChild(note);
    }

    var form = el('div', 'hm-form');
    var dateInput = document.createElement('input'); dateInput.type = 'date'; dateInput.className = 'hm-date';
    var nameInput = document.createElement('input'); nameInput.type = 'text'; nameInput.placeholder = 'ชื่อวันหยุด เช่น วันหยุดพิเศษ (มติ ครม.)'; nameInput.className = 'hm-name';
    var addBtn = el('button', 'hm-add-btn', '+ เพิ่มวันหยุด');
    addBtn.onclick = function () {
      if (!dateInput.value) { dateInput.focus(); return; }
      if (!nameInput.value.trim()) { nameInput.focus(); return; }
      addHoliday(dateInput.value, nameInput.value.trim());
      dateInput.value = ''; nameInput.value = '';
      renderPanel(root);
    };
    form.appendChild(dateInput); form.appendChild(nameInput); form.appendChild(addBtn);
    root.appendChild(form);

    var listWrap = el('div', 'hm-list');
    var byYear = {};
    list.forEach(function (h) {
      var by = h.date.getFullYear() + 543;
      (byYear[by] = byYear[by] || []).push(h);
    });
    Object.keys(byYear).sort().forEach(function (by) {
      listWrap.appendChild(el('div', 'hm-year', 'พ.ศ. ' + by));
      byYear[by].forEach(function (h) {
        var row = el('div', 'hm-row' + (h.custom ? ' hm-custom' : ''));
        row.appendChild(el('span', 'hm-date-lbl', h.date.getDate() + ' ' + MN[h.date.getMonth()]));
        row.appendChild(el('span', 'hm-name-lbl', h.name + (h.custom ? ' (เพิ่มเอง)' : '')));
        var delBtn = el('button', 'hm-del-btn', '✕');
        delBtn.title = 'ลบวันหยุดนี้';
        delBtn.onclick = function () { removeHoliday(h); renderPanel(root); };
        row.appendChild(delBtn);
        listWrap.appendChild(row);
      });
    });
    root.appendChild(listWrap);

    var actions = el('div', 'hm-actions');
    var exportBtn = el('button', 'hm-export-btn', '⬇ ดาวน์โหลดไฟล์ holidays.js');
    exportBtn.onclick = exportJS;
    actions.appendChild(exportBtn);
    if (ov.added.length || ov.removed.length) {
      var resetBtn = el('button', 'hm-reset-btn', 'ล้างการแก้ไขทั้งหมด');
      resetBtn.onclick = function () { resetOverrides(); renderPanel(root); };
      actions.appendChild(resetBtn);
    }
    root.appendChild(actions);
  }

  function openPanel() {
    var existing = document.getElementById('hmOverlay');
    if (existing) existing.remove();
    var overlay = el('div', 'hm-overlay'); overlay.id = 'hmOverlay';
    var modal = el('div', 'hm-modal');
    var head = el('div', 'hm-head');
    head.appendChild(el('span', 'hm-title', '⚙ จัดการวันหยุดราชการ'));
    var closeBtn = el('button', 'hm-close', '✕');
    closeBtn.onclick = function () { overlay.remove(); };
    head.appendChild(closeBtn);
    modal.appendChild(head);
    var body = el('div', 'hm-body');
    modal.appendChild(body);
    overlay.appendChild(modal);
    overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };
    document.body.appendChild(overlay);
    renderPanel(body);
  }

  global.HolidayManager = {
    getEffective: getEffective,
    getDatesForCalendar: getDatesForCalendar,
    addHoliday: addHoliday,
    removeHoliday: removeHoliday,
    resetOverrides: resetOverrides,
    exportJS: exportJS,
    openPanel: openPanel
  };
})(window);
