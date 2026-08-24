/* discharged-roster.js — รายชื่อจำหน่าย/ออกราชการ (ภารกิจ + สถานที่ + ระยะเวลา)
 * เก็บข้อมูลใน Google Sheet แยกต่างหาก (ของผู้ใช้เอง) ผ่าน Apps Script Web App
 * ที่เขียนไว้เฉพาะสำหรับฟีเจอร์นี้ — ต่างจากชีตข้อมูลลาหลักซึ่งเป็นของบัญชีอื่นและอ่านได้อย่างเดียว
 */
(function (global) {
  'use strict';

  var ROSTER_URL = 'https://script.google.com/macros/s/AKfycbxulARybgIvYMP0_hT4O9dUn_sRXIxVf_uM3m8hpR1yM38y_6GSa0uf9ncccKbBtwQc/exec';
  var ROSTER_TOKEN = 'a4d3812c540b4016ab82e1bcda81975e';

  var MN = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];

  function parseCell(v) {
    if (!v) return null;
    var d = new Date(v);
    return isNaN(d) ? null : d;
  }
  function fmt(d) { return d ? (d.getDate() + ' ' + MN[d.getMonth()] + ' ' + (d.getFullYear() + 543)) : null; }
  function dayDiff(a, b) { return Math.round((b - a) / 86400000); }
  function todayMidnight() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function ymdEq(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

  // สถานะ ณ วันที่ระบุ (refDate) — ใช้วันนี้จริงถ้าไม่ระบุ
  function statusOf(r, refDate) {
    var t = refDate || todayMidnight();
    if (!r.end) return { cls: 'ongoing', label: 'ปฏิบัติงานอยู่' };
    var left = dayDiff(t, r.end);
    if (left < 0) return { cls: 'overdue', label: 'ครบกำหนดแล้ว' };
    if (left <= 7) return { cls: 'soon', label: 'ใกล้ครบกำหนด (' + left + ' วัน)' };
    return { cls: 'ongoing', label: 'ปฏิบัติงานอยู่' };
  }

  // มีผลต่อกำลังพลในวันที่ระบุหรือไม่ (อยู่ในช่วง start..end หรือไม่มี end) — ค่าเริ่มต้นคือวันนี้จริง
  function isActiveOn(r, refDate) {
    var t = refDate || todayMidnight();
    if (r.start && t < r.start) return false;
    if (r.end && t > r.end) return false;
    return true;
  }

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  var ROWS = [];       // แคชล่าสุดจาก backend
  var mountEl = null;
  var onChangeCb = null;
  var getEmployeesCb = null; // () => [{name, note}] รายชื่อพนักงานปัจจุบัน จากชีต "รายชื่อพนักงาน" (โหลดโดย app.js อยู่แล้ว)
  var viewDate = null; // วันที่กำลังดูอยู่บนแดชบอร์ด (ตั้งจาก app.js) ใช้เป็นฐานคำนวณสถานะในตาราง — null = วันนี้จริง

  async function fetchRows() {
    var res = await fetch(ROSTER_URL);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var json = await res.json();
    var raw = (json.data || []).slice(1); // ตัดหัวตาราง
    ROWS = raw.filter(function (r) { return r[0] && r[1]; }).map(function (r) {
      return { id: r[0], name: r[1], mission: r[2], location: r[3], start: parseCell(r[4]), end: parseCell(r[5]) };
    });
    return ROWS;
  }

  async function postAction(payload) {
    payload.token = ROSTER_TOKEN;
    var res = await fetch(ROSTER_URL, { method: 'POST', body: JSON.stringify(payload) });
    var json = await res.json().catch(function () { return {}; });
    if (json.error) throw new Error(json.error);
    return json;
  }

  // นับจำนวนคนที่ "จำหน่าย/ออกราชการ" มีผล ณ วันที่ระบุ (refDate) — ใช้วันนี้จริงถ้าไม่ระบุ
  function activeCount(refDate) {
    var t = refDate ? new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()) : todayMidnight();
    return ROWS.filter(function (r) { return isActiveOn(r, t); }).length;
  }

  function renderTable() {
    if (!mountEl) return;
    mountEl.innerHTML = '';

    var effDate = viewDate || todayMidnight();
    var isRealToday = ymdEq(effDate, todayMidnight());

    var head = el('div', 'dr-head');
    head.appendChild(el('span', 'dr-count', ROWS.length ? '· ' + ROWS.length + ' คน' : ''));
    var actions = el('div', 'dr-head-actions');
    var addBtn = el('button', 'dr-add-btn', '+ เพิ่มรายชื่อ');
    addBtn.onclick = openAddModal;
    actions.appendChild(addBtn);
    head.appendChild(actions);
    mountEl.appendChild(head);

    if (!isRealToday) {
      mountEl.appendChild(el('div', 'dr-viewdate-note', 'สถานะด้านล่างคำนวณอ้างอิงวันที่กำลังดู: ' + fmt(effDate) + ' (ไม่ใช่วันนี้จริง)'));
    }

    var scrollWrap = el('div', 'tbl-wrap');
    var table = el('table');
    var thead = el('thead');
    var htr = el('tr');
    ['#', 'ชื่อ-สกุล', 'ภารกิจ', 'สถานที่ปฏิบัติราชการ', 'ระยะเวลา', 'สถานะ', ''].forEach(function (h) {
      htr.appendChild(el('th', null, h));
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = el('tbody');
    if (!ROWS.length) {
      var etr = el('tr');
      var etd = el('td', 'empty-cell', 'ไม่มีรายการ');
      etd.colSpan = 7;
      etr.appendChild(etd);
      tbody.appendChild(etr);
    } else {
      ROWS.forEach(function (r, i) {
        var st = statusOf(r, effDate);
        var pillCls = 'dr-pill dr-' + st.cls;
        var tr = el('tr');
        tr.appendChild(el('td', 'rank-cell', String(i + 1)));

        var nameTd = el('td');
        nameTd.appendChild(el('span', pillCls, r.name));
        tr.appendChild(nameTd);

        var missionTd = el('td');
        missionTd.appendChild(el('span', pillCls, r.mission));
        tr.appendChild(missionTd);

        var locTd = el('td');
        locTd.appendChild(el('span', pillCls, r.location));
        tr.appendChild(locTd);

        var durTd = el('td');
        if (r.start && r.end) {
          var rangeLine = el('div');
          rangeLine.appendChild(el('span', pillCls, fmt(r.start) + ' – ' + fmt(r.end)));
          durTd.appendChild(rangeLine);
          durTd.appendChild(el('div', 'dr-days dr-' + st.cls, (dayDiff(r.start, r.end) + 1) + ' วัน'));
        } else if (r.start) {
          var rangeLine2 = el('div');
          rangeLine2.appendChild(el('span', pillCls, fmt(r.start) + ' – ปัจจุบัน'));
          durTd.appendChild(rangeLine2);
        } else {
          durTd.appendChild(el('div', 'dr-days dr-' + st.cls, 'ไม่ระบุ'));
        }
        tr.appendChild(durTd);

        var stTd = el('td');
        var pill = el('span', pillCls, st.label);
        stTd.appendChild(pill);
        tr.appendChild(stTd);

        var actTd = el('td');
        var delBtn = el('button', 'dr-del-btn', '✕');
        delBtn.title = 'ลบรายการนี้';
        delBtn.onclick = function () { deleteRow(r.id); };
        actTd.appendChild(delBtn);
        tr.appendChild(actTd);

        tbody.appendChild(tr);
      });
    }
    table.appendChild(tbody);
    scrollWrap.appendChild(table);
    mountEl.appendChild(scrollWrap);

    var legend = el('div', 'dr-legend');
    legend.appendChild(el('span', 'dr-legend-item', '🟢 ปฏิบัติงานอยู่'));
    legend.appendChild(el('span', 'dr-legend-item', '🟠 ใกล้ครบกำหนด (≤ 7 วัน)'));
    legend.appendChild(el('span', 'dr-legend-item', '🔴 ครบกำหนดแล้ว — ควรทบทวน'));
    mountEl.appendChild(legend);
  }

  async function refresh() {
    try {
      await fetchRows();
      renderTable();
      if (onChangeCb) onChangeCb(activeCount());
    } catch (e) {
      if (mountEl) mountEl.innerHTML = '<div class="empty-cell">โหลดรายชื่อไม่สำเร็จ: ' + e.message + '</div>';
    }
  }

  async function deleteRow(id) {
    if (!confirm('ลบรายการนี้ออกจากรายชื่อจำหน่าย/ออกราชการ?')) return;
    try {
      await postAction({ action: 'delete', id: id });
      await refresh();
    } catch (e) {
      alert('ลบไม่สำเร็จ: ' + e.message);
    }
  }

  function openAddModal() {
    var existing = document.getElementById('drOverlay');
    if (existing) existing.remove();

    var overlay = el('div', 'dr-overlay'); overlay.id = 'drOverlay';
    var modal = el('div', 'dr-modal');

    var head = el('div', 'dr-modal-head');
    head.appendChild(el('span', null, '+ เพิ่มรายชื่อจำหน่าย/ออกราชการ'));
    var closeBtn = el('button', null, '✕');
    closeBtn.onclick = function () { overlay.remove(); };
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = el('div', 'dr-modal-body');

    function field(labelTxt, type, placeholder) {
      var wrap = el('div', 'dr-field');
      wrap.appendChild(el('label', null, labelTxt));
      var input = document.createElement('input');
      input.type = type;
      if (placeholder) input.placeholder = placeholder;
      wrap.appendChild(input);
      body.appendChild(wrap);
      return input;
    }

    function nameSelectField() {
      var wrap = el('div', 'dr-field');
      wrap.appendChild(el('label', null, 'ยศ ชื่อ-สกุล'));
      var select = document.createElement('select');
      var employees = (getEmployeesCb && getEmployeesCb()) || [];
      var placeholder = document.createElement('option');
      placeholder.value = ''; placeholder.textContent = '— เลือกชื่อจากรายชื่อพนักงาน —';
      select.appendChild(placeholder);
      employees.forEach(function (e) {
        var opt = document.createElement('option');
        opt.value = e.name; opt.textContent = e.name;
        select.appendChild(opt);
      });
      wrap.appendChild(select);
      body.appendChild(wrap);
      return select;
    }

    var fName = nameSelectField();
    var fMission = field('ภารกิจ', 'text', 'เช่น ช่วยราชการ, อบรม, ปฏิบัติงานพิเศษ');
    var fLocation = field('สถานที่ปฏิบัติราชการ', 'text', 'เช่น สถทค.ชั้น๒ (หาดใหญ่)');

    var row = el('div', 'dr-field-row');
    var wrapS = el('div', 'dr-field'); wrapS.appendChild(el('label', null, 'วันที่เริ่ม'));
    var fStart = document.createElement('input'); fStart.type = 'date'; wrapS.appendChild(fStart);
    var wrapE = el('div', 'dr-field'); wrapE.appendChild(el('label', null, 'วันที่สิ้นสุด'));
    var fEnd = document.createElement('input'); fEnd.type = 'date'; wrapE.appendChild(fEnd);
    row.appendChild(wrapS); row.appendChild(wrapE);
    body.appendChild(row);

    var checkline = el('label', 'dr-checkline');
    var fNoEnd = document.createElement('input'); fNoEnd.type = 'checkbox';
    checkline.appendChild(fNoEnd);
    checkline.appendChild(document.createTextNode(' ไม่ระบุวันสิ้นสุด (จนกว่าจะมีคำสั่งเปลี่ยนแปลง)'));
    body.appendChild(checkline);
    fNoEnd.onchange = function () { fEnd.disabled = fNoEnd.checked; if (fNoEnd.checked) fEnd.value = ''; };

    var msg = el('div', 'dr-modal-msg');
    body.appendChild(msg);

    var actions = el('div', 'dr-modal-actions');
    var cancelBtn = el('button', 'dr-btn-secondary', 'ยกเลิก');
    cancelBtn.onclick = function () { overlay.remove(); };
    var saveBtn = el('button', 'dr-btn-primary', 'บันทึก');
    saveBtn.onclick = async function () {
      var name = fName.value.trim();
      var mission = fMission.value.trim();
      var location = fLocation.value.trim();
      var start = fStart.value;
      var end = fNoEnd.checked ? '' : fEnd.value;
      if (!name) { fName.focus(); return; }
      if (!mission) { fMission.focus(); return; }
      if (!location) { fLocation.focus(); return; }
      if (!start) { fStart.focus(); return; }
      saveBtn.disabled = true; saveBtn.textContent = 'กำลังบันทึก...';
      try {
        await postAction({ action: 'add', name: name, mission: mission, location: location, start: start, end: end });
        overlay.remove();
        await refresh();
      } catch (e) {
        msg.textContent = 'บันทึกไม่สำเร็จ: ' + e.message;
        saveBtn.disabled = false; saveBtn.textContent = 'บันทึก';
      }
    };
    actions.appendChild(cancelBtn); actions.appendChild(saveBtn);
    body.appendChild(actions);

    modal.appendChild(body);
    overlay.appendChild(modal);
    overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };
    document.body.appendChild(overlay);
    fName.focus();
  }

  global.DischargedRoster = {
    init: function (opts) {
      mountEl = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
      onChangeCb = opts.onChange || null;
      getEmployeesCb = opts.getEmployees || null;
      refresh();
    },
    refresh: refresh,
    activeCount: activeCount,
    // ตั้งวันที่ที่กำลังดูอยู่บนแดชบอร์ด ให้สถานะในตาราง (🟢🟠🔴) คำนวณอ้างอิงวันเดียวกัน — ไม่ระบุ/null = วันนี้จริง
    setViewDate: function (date) {
      viewDate = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()) : null;
      renderTable();
    }
  };
})(window);
