/**
 * RTAF daily shift-status report — Apps Script backend.
 * Bind this script to the Google Sheet that will hold the data
 * (Extensions > Apps Script from within that Sheet), then run
 * setupSheets() once from the editor before deploying as a web app.
 */

const SHEETS = {
  STAFF: 'Staff_List',
  DAILY: 'Daily_Summary',
  LOGS: 'Incident_Logs',
  AC_UNITS: 'AC_Units',
  ICSS_SITES: 'ICSS_Sites',
  SAT_PHONES: 'Sat_Phones',
  MSAN_SITES: 'MSAN_Sites',
};

// Source: "รายชื่อเจ้าหน้าที่ทั้งหมด.jpg" — seeded into Staff_List on first setup only.
const DEFAULT_STAFF = [
  ['น.อ.', 'ณรงค์ทัต สงวนเสริมผล', 'ประจำ สอ.ทอ. และ รรก.หน.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['ร.อ.', 'ก้องเกียรติ แสงศิริอนันต์', 'รอง หน.ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['ร.ท.หญิง', 'กรกนก วิวรากานนท์', 'น.ช่างโทรศัพท์ ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['ร.ท.', 'วรกฤต วงษ์คำช้าง', 'รอง หน.ฝชซ.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'อดิศร ช่วยนุกูล', 'ช่างซ่อมบำรุง ฝชซ.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'ต่อวงศ์ ยิงสูง', 'เจ้าหน้าที่โทรศัพท์อาวุโส ผคศ.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'ธีรวิทย์ จินาวัฒน์', 'จนท.ผงส.ฝผก.ผจง.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'พงษ์ศักดิ์ ศรีสุภผลโภชน์', 'ช่างโทรศัพท์ ฝชท.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'สุรเชษฐ ผงษา', 'จนท.โทรศัพท์ ฝปค.ผคศ.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'จักราวุธ หงษ์เวียงจันทร์', 'ช่างโทรศัพท์ ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'ธนพล ยงคะวิสัย', 'ช่างโทรศัพท์ ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['พ.อ.อ.', 'เชาวฤทธิ์ คำมีรักษ์', 'ช่างซ่อมบำรุง ฝชซ.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['จ.อ.', 'วัชร บุญลึก', 'ช่างโทรคมนาคม ฝปทค.๒ ฝปท.กทค.กสท.สอ.ทอ.'],
  ['จ.อ.', 'วิทยา สารักษ์', 'จนท.ควบคุมและตรวจสอบ ฝตด.ผคศ.กทศ.กสท.สอ.ทอ.'],
  ['จ.อ.', 'กิตติกรณ์ สอนจันทร์', 'ช่างโทรศัพท์ ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['จ.ท.', 'ธนพล คมขำ', 'ช่างซ่อมบำรุง ฝชซ.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['จ.ท.', 'สรวิชญ์ เย็นใจ', 'ช่างโทรศัพท์ ฝทช.ผชท.กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'โมไนย งามขำ', 'ช่างสื่อสาร ระดับ ช ๒ กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'พีรศักดิ์ ศรีศิริ', 'ช่างชุมสายโทรศัพท์ กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'จินดา กันธาหล้า', 'ช่างเครื่องสื่อสาร กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'ณรินพันธ์ สุวรรณเวศน์', 'ช่างเครื่องสื่อสาร กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'วันชัย ศรีคุ้มวงษ์', 'ช่างชุมสายโทรศัพท์ กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'ธีรพัฒน์ ผลไพบูลย์', 'ช่างเครื่องสื่อสาร กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'สรศักดิ์ วันเอเลาะ', 'ช่างโทรศัพท์ กทศ.กสท.สอ.ทอ.'],
  ['น.ส.', 'อธิฏฐาน ม่วงประเสริฐ', 'พนักงานธุรการ กทศ.กสท.สอ.ทอ.'],
  ['น.ส.', 'ศุภกานต์ คงสวี', 'ช่างโทรศัพท์ กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'อานุภาพ อุรุทมา', 'ช่างกลโรงงาน กทศ.กสท.สอ.ทอ.'],
  ['นาย', 'วงศกร พานทอง', 'ช่างเครื่องสื่อสาร กทศ.กสท.สอ.ทอ.'],
];

// Source: ทะเบียนครุภัณฑ์เครื่องปรับอากาศ (35 รายการ) + หมายเลขที่พบเพิ่มเติมในรายงานเวร — seeded into AC_Units on first setup only.
const DEFAULT_AC_UNITS = [
  ['723',   'SAIJO',    '36,000 BTU', 'ห้องชุมสาย AVAYA', ''],
  ['2010',  'CARRIER',  '10 ตัน',      'ห้องชุมสาย AVAYA', ''],
  ['2011',  'CARRIER',  '10 ตัน',      'ห้องชุมสาย AVAYA', ''],
  ['725',   '-',        '-',           'ไม่ระบุห้อง (พบในรายงานเวร)', ''],
  ['728',   '-',        '-',           'ไม่ระบุห้อง (พบในรายงานเวร)', ''],
  ['2012',  'CARRIER',  '10 ตัน',      'ห้องประชุม', ''],
  ['30685', 'CARRIER',  '20 ตัน',      'ห้องแอร์ใหญ่ฝั่ง Nortel', ''],
  ['16671', 'CARRIER',  '9,000 BTU',  'ห้องคลัง D1', ''],
  ['16672', 'CARRIER',  '9,000 BTU',  'ห้องคลัง D1', ''],
  ['724',   'SAIJO',    '36,000 BTU', 'ห้องคลัง D3', ''],
  ['741',   'SAIJO',    '13,000 BTU', 'หน.ผชท.กทศ.กสท.', ''],
  ['738',   'SAIJO',    '13,000 BTU', 'ห้องนายทหารสัญญาบัตร', ''],
  ['743',   'SAIJO',    '13,000 BTU', 'ห้องนายทหารสัญญาบัตร (เดิม)', ''],
  ['739',   'SAIJO',    '13,000 BTU', 'ห้องนายทหารสัญญาบัตร (เดิม)', ''],
  ['748',   'SAIJO',    '18,000 BTU', 'ห้องนายทหารอาวุโส', ''],
  ['745',   'SAIJO',    '18,000 BTU', 'ห้องนายทหารอาวุโส', ''],
  ['735',   'SAIJO',    '18,000 BTU', 'ห้องธุระการ', ''],
  ['257',   'EMINENT',  '5 ตัน',       'ไม่ระบุห้อง', 'รอจำหน่าย'],
  ['258',   'AIR TEMP', '5 ตัน',       'ไม่ระบุห้อง', 'รอจำหน่าย'],
  ['3972',  'CARRIER',  '10 ตัน',      'ไม่ระบุห้อง', 'รอจำหน่าย'],
  ['2009',  'CARRIER',  '10 ตัน',      'ไม่ระบุห้อง', 'รอจำหน่าย'],
  ['12262', 'TRANE',    '5 ตัน',       'ห้องชุมสาย Nortel', 'รอรื้อถอน'],
  ['12264', 'TRANE',    '5 ตัน',       'ห้องชุมสาย Nortel', 'รอรื้อถอน'],
];

// Source: สรุปแผนปฏิบัติงาน (PowerPoint) เดือน พ.ค. 69 — ครบ 25 สถานีตามที่เอกสารระบุ (สถานีที่ 25 "หอเคลื่อนที่" ตกหล่นจากรายชื่อในสไลด์ต้นฉบับ) — seeded into ICSS_Sites on first setup only.
const DEFAULT_ICSS_SITES = [
  'ศคปอ.กท. (กรุงเทพฯ)', 'ภูหมันขาว', 'บน.๔', 'สร.กาญจนบุรี', 'สร.ภูเก็ต', 'สร.สมุย',
  'สร.เขาเขียว', 'เขาพนมรุ้ง', 'สร.ดอยอินทนนท์', 'บ้านลาดช้าง', 'ศทค.ชั้น ๒ ขอนแก่น', 'บน.๓',
  'ผสฝอ.บน.๒', 'สร.บ้านเพ', 'บ้านทอน', 'ศทค.ชั้น ๒ ประจวบฯ', 'บ้านทุ่งโพธ์', 'ภูเขียว',
  'สถทค.เขาวงจันทร์แดง', 'ศคปอ.สฎ.', 'บน.๑', 'สร.หาดใหญ่', 'สร.ภูสิงห์', 'ภูโค้ง', 'หอเคลื่อนที่',
];

// Source: รายงานสรุปแผนปฏิบัติงาน (PowerPoint) — โทรศัพท์ดาวเทียม IsatPhone 2 จำนวน 5 เครื่อง — seeded into Sat_Phones on first setup only.
const DEFAULT_SAT_PHONES = [
  ['870776 169663', ''],
  ['870776 170663', 'ภารกิจสนับสนุนชายแดนไทย-กัมพูชา (30/12/68 – จนจบภารกิจ)'],
  ['870776 170665', ''],
  ['870776 169665', ''],
  ['870776 402322', ''],
];

// Source: สรุปแผนปฏิบัติงาน (PowerPoint) — โหนด MSAN (ระบบย่อยของชุมสายโทรศัพท์) จำนวน 13 สถานที่ — seeded into MSAN_Sites on first setup only.
const DEFAULT_MSAN_SITES = [
  'ดอนเมือง', 'ชอ.บางซื่อ', 'บน.1', 'บน.2', 'บน.4', 'บน.5', 'บน.7',
  'บน.21', 'บน.23', 'บน.41', 'บน.46', 'บน.56', 'รร.การบิน',
];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('รายงานสถานภาพระบบสื่อสารประจำวัน')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getSheet_(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error(`ไม่พบชีต "${name}" — กรุณารัน setupSheets() ก่อน`);
  return sheet;
}

/**
 * Run this once from the Apps Script editor (select it in the function
 * dropdown, then Run) before deploying. Safe to re-run — it only creates
 * sheets/headers that don't already exist.
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss.getSheetByName(SHEETS.STAFF)) {
    const staff = ss.insertSheet(SHEETS.STAFF);
    staff.appendRow(['Staff_ID', 'Rank', 'Name', 'Position']);
    DEFAULT_STAFF.forEach((row, i) => staff.appendRow([i + 1, row[0], row[1], row[2]]));
    staff.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.DAILY)) {
    const daily = ss.insertSheet(SHEETS.DAILY);
    daily.appendRow(['Timestamp', 'Report_Date', 'Sender_Name', 'Receiver_Name', 'Handover_Time', 'Other_Remarks']);
    daily.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.LOGS)) {
    const logs = ss.insertSheet(SHEETS.LOGS);
    logs.appendRow(['Log_ID', 'Timestamp', 'Report_Date', 'System_Category', 'Sub_System', 'Status', 'Issue_Detail', 'Action_Taken']);
    logs.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.AC_UNITS)) {
    const acUnits = ss.insertSheet(SHEETS.AC_UNITS);
    acUnits.appendRow(['Code', 'Brand', 'Size', 'Room', 'Note']);
    DEFAULT_AC_UNITS.forEach(row => acUnits.appendRow(row));
    acUnits.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.ICSS_SITES)) {
    const icssSites = ss.insertSheet(SHEETS.ICSS_SITES);
    icssSites.appendRow(['Site_Name']);
    DEFAULT_ICSS_SITES.forEach(name => icssSites.appendRow([name]));
    icssSites.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.SAT_PHONES)) {
    const satPhones = ss.insertSheet(SHEETS.SAT_PHONES);
    satPhones.appendRow(['Number', 'Holder']);
    DEFAULT_SAT_PHONES.forEach(row => satPhones.appendRow(row));
    satPhones.setFrozenRows(1);
  }

  if (!ss.getSheetByName(SHEETS.MSAN_SITES)) {
    const msanSites = ss.insertSheet(SHEETS.MSAN_SITES);
    msanSites.appendRow(['Site_Name']);
    DEFAULT_MSAN_SITES.forEach(name => msanSites.appendRow([name]));
    msanSites.setFrozenRows(1);
  }
}

/**
 * The commander's email is entered on the form itself (not hardcoded).
 * We still remember the last one used, per deployment, so the field
 * pre-fills next time someone opens the form.
 */
function setCommanderEmail(email) {
  PropertiesService.getScriptProperties().setProperty('COMMANDER_EMAIL', email);
}
function getCommanderEmail() {
  return PropertiesService.getScriptProperties().getProperty('COMMANDER_EMAIL') || '';
}

/**
 * Remembers the sender/receiver from the most recently saved report, so the
 * form pre-fills them next time instead of requiring them to be picked again.
 */
function setLastShiftNames_(sender, receiver) {
  const props = PropertiesService.getScriptProperties();
  if (sender) props.setProperty('LAST_SENDER', sender);
  if (receiver) props.setProperty('LAST_RECEIVER', receiver);
}
function getLastShiftNames() {
  const props = PropertiesService.getScriptProperties();
  return {
    sender: props.getProperty('LAST_SENDER') || '',
    receiver: props.getProperty('LAST_RECEIVER') || '',
  };
}

/* ---------------- Staff_List ---------------- */

function getStaffList() {
  const sheet = getSheet_(SHEETS.STAFF);
  const rows = sheet.getDataRange().getValues();
  rows.shift(); // header
  return rows.filter(r => r[2]).map(r => ({ id: r[0], rank: r[1], name: r[2], pos: r[3] }));
}

function addStaffMember(rank, name, pos) {
  const sheet = getSheet_(SHEETS.STAFF);
  const lastRow = sheet.getLastRow();
  const ids = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 1).getValues().flat().filter(v => v !== '') : [];
  const nextId = ids.length ? Math.max.apply(null, ids) + 1 : 1;
  sheet.appendRow([nextId, rank, name, pos]);
  return getStaffList();
}

function removeStaffMember(staffId) {
  const sheet = getSheet_(SHEETS.STAFF);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(staffId)) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
  return getStaffList();
}

/* ---------------- AC_Units ---------------- */

function getACUnits() {
  const sheet = getSheet_(SHEETS.AC_UNITS);
  const rows = sheet.getDataRange().getValues();
  rows.shift(); // header
  return rows.filter(r => r[0]).map(r => ({ code: String(r[0]), brand: r[1], size: r[2], room: r[3], note: r[4] || '' }));
}

function addACUnit(code, brand, size, room, note) {
  const sheet = getSheet_(SHEETS.AC_UNITS);
  const existing = getACUnits();
  if (existing.some(u => u.code === String(code))) {
    throw new Error(`มีเลขที่ ชย.ทอ.${code} อยู่แล้ว`);
  }
  sheet.appendRow([code, brand || '-', size || '-', room || 'ไม่ระบุห้อง', note || '']);
  return getACUnits();
}

function removeACUnit(code) {
  const sheet = getSheet_(SHEETS.AC_UNITS);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(code)) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
  return getACUnits();
}

/* ---------------- ICSS_Sites ---------------- */

function getICSSSites() {
  const sheet = getSheet_(SHEETS.ICSS_SITES);
  const rows = sheet.getDataRange().getValues();
  rows.shift(); // header
  return rows.filter(r => r[0]).map(r => r[0]);
}

function addICSSSite(name) {
  const sheet = getSheet_(SHEETS.ICSS_SITES);
  if (getICSSSites().includes(name)) {
    throw new Error(`มีสถานี ${name} อยู่แล้ว`);
  }
  sheet.appendRow([name]);
  return getICSSSites();
}

function removeICSSSite(name) {
  const sheet = getSheet_(SHEETS.ICSS_SITES);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === name) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
  return getICSSSites();
}

/* ---------------- Sat_Phones ---------------- */

function getSatPhones() {
  const sheet = getSheet_(SHEETS.SAT_PHONES);
  const rows = sheet.getDataRange().getValues();
  rows.shift(); // header
  return rows.filter(r => r[0]).map(r => ({ number: String(r[0]), holder: r[1] || '' }));
}

function addSatPhone(number, holder) {
  const sheet = getSheet_(SHEETS.SAT_PHONES);
  if (getSatPhones().some(p => p.number === number)) {
    throw new Error(`มีเครื่องหมายเลข ${number} อยู่แล้ว`);
  }
  sheet.appendRow([number, holder || '']);
  return getSatPhones();
}

function removeSatPhone(number) {
  const sheet = getSheet_(SHEETS.SAT_PHONES);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(number)) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
  return getSatPhones();
}

/* ---------------- MSAN_Sites ---------------- */

function getMSANSites() {
  const sheet = getSheet_(SHEETS.MSAN_SITES);
  const rows = sheet.getDataRange().getValues();
  rows.shift(); // header
  return rows.filter(r => r[0]).map(r => r[0]);
}

function addMSANSite(name) {
  const sheet = getSheet_(SHEETS.MSAN_SITES);
  if (getMSANSites().includes(name)) {
    throw new Error(`มีสถานี ${name} อยู่แล้ว`);
  }
  sheet.appendRow([name]);
  return getMSANSites();
}

function removeMSANSite(name) {
  const sheet = getSheet_(SHEETS.MSAN_SITES);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === name) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
  return getMSANSites();
}

/* ---------------- Daily_Summary / Incident_Logs ---------------- */

/**
 * payload: { date, sender, receiver, time, otherRemarks,
 *            systems: [{ id, num, name, items: [{ name, status, reason, action, time }] }] }
 */
function saveReportData(payload) {
  const daily = getSheet_(SHEETS.DAILY);
  const logs = getSheet_(SHEETS.LOGS);
  const now = new Date();

  daily.appendRow([now, payload.date, payload.sender, payload.receiver, payload.time, payload.otherRemarks || '']);
  setLastShiftNames_(payload.sender, payload.receiver);

  (payload.systems || []).forEach(sys => {
    (sys.items || []).forEach(item => {
      if (item.status === 'fault') {
        const unitsPart = (item.units && item.units.length) ? `ชย.ทอ.${item.units.join(', ชย.ทอ.')} — ` : '';
        logs.appendRow([
          Utilities.getUuid(), now, payload.date,
          sys.name, item.name, 'ขัดข้อง',
          unitsPart + (item.reason || ''), item.action || '',
        ]);
      }
    });
  });

  return { ok: true, message: 'บันทึกข้อมูลลง Google Sheets เรียบร้อยแล้ว' };
}

function normalizeDateStr_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

// Sheets stores a HH:mm-looking cell as a real Date/time value. A raw Date
// object nested inside the object returned by getHistoricalReport() corrupts
// google.script.run's client-side deserialization (the success handler ends
// up receiving null instead of the object) — so this must always come back
// as a plain string.
function normalizeTimeStr_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'HH:mm');
  }
  return String(val || '').trim();
}

/**
 * Reconstructs a past day's report from Daily_Summary + Incident_Logs, for the
 * "Export PDF ย้อนหลัง" feature. Only faulted items are ever logged per system
 * (see saveReportData above), so any system with no matching Incident_Logs row
 * for the date is treated as ปกติ when the client rebuilds the print table.
 */
function getHistoricalReport(dateStr) {
  const daily = getSheet_(SHEETS.DAILY);
  const dailyRows = daily.getDataRange().getValues();
  let match = null;
  for (let i = 1; i < dailyRows.length; i++) {
    if (normalizeDateStr_(dailyRows[i][1]) === dateStr) match = dailyRows[i];
  }
  if (!match) return { found: false };

  const logs = getSheet_(SHEETS.LOGS);
  const logRows = logs.getDataRange().getValues();
  const faultsBySystem = {};
  for (let i = 1; i < logRows.length; i++) {
    const row = logRows[i];
    if (normalizeDateStr_(row[2]) !== dateStr) continue;
    const sysName = row[3];
    if (!faultsBySystem[sysName]) faultsBySystem[sysName] = [];
    faultsBySystem[sysName].push({ subSystem: row[4], issueDetail: row[6], actionTaken: row[7] });
  }

  return {
    found: true,
    date: dateStr,
    sender: match[2],
    receiver: match[3],
    time: normalizeTimeStr_(match[4]),
    otherRemarks: match[5] || '',
    faultsBySystem,
  };
}

/**
 * Real incident history for the Dashboard tab's "ความถี่ขัดข้องรายระบบ" bar
 * chart and "บันทึกเหตุการณ์" table — reads Incident_Logs directly (only
 * faulted items are ever logged there). Incident_Logs has no pending/resolved
 * status of its own, so a row counts as "resolved" when Action_Taken has text
 * and "pending" otherwise. "by" (ผู้รายงาน) is looked up from the Daily_Summary
 * row for the same date, since Incident_Logs doesn't store who filed it.
 */
function getRecentIncidentLogs(days) {
  const daily = getSheet_(SHEETS.DAILY);
  const dailyRows = daily.getDataRange().getValues();
  const senderByDate = {};
  for (let i = 1; i < dailyRows.length; i++) {
    senderByDate[normalizeDateStr_(dailyRows[i][1])] = dailyRows[i][2];
  }

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (days || 30));
  const cutoffStr = Utilities.formatDate(cutoff, Session.getScriptTimeZone(), 'yyyy-MM-dd');

  const logs = getSheet_(SHEETS.LOGS);
  const logRows = logs.getDataRange().getValues();
  const result = [];
  for (let i = 1; i < logRows.length; i++) {
    const row = logRows[i];
    const dateStr = normalizeDateStr_(row[2]);
    if (dateStr < cutoffStr) continue;
    result.push({
      date: dateStr,
      sys: row[3],
      sub: row[4],
      status: row[7] ? 'resolved' : 'pending',
      reason: row[6],
      action: row[7] || '',
      by: senderByDate[dateStr] || '-',
    });
  }
  result.sort((a, b) => b.date.localeCompare(a.date));
  return result;
}

/**
 * Builds a report doc from the payload, converts it to PDF, emails it to the
 * address entered on the form, then discards the intermediate Google Doc.
 */
function generateAndSendPDF(payload) {
  const recipient = (payload.commanderEmail || '').trim();
  if (!recipient) throw new Error('ไม่ได้ระบุอีเมลผู้บังคับบัญชาในฟอร์ม');

  const doc = DocumentApp.create('รายงานรับ-ส่งเวร_' + payload.date);
  const body = doc.getBody();

  body.appendParagraph('รายงานรับ-ส่งเวรประจำวัน ผชท.กทศ.กสท.สอ.ทอ.')
    .setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph(
    `วันที่: ${payload.date}    ผู้ส่งเวร: ${payload.sender}    ผู้รับเวร: ${payload.receiver}    เวลา: ${payload.time}`
  );

  const tableData = [['ระบบ', 'สถานะ', 'รายละเอียด/สาเหตุ']];
  (payload.systems || []).forEach(sys => {
    const faults = (sys.items || []).filter(i => i.status === 'fault');
    const detail = faults.length
      ? faults.map(f => {
          const unitsPart = (f.units && f.units.length) ? `ชย.ทอ.${f.units.join(', ชย.ทอ.')} — ` : '';
          return `${f.name}: ${unitsPart}${f.reason || 'ไม่ระบุสาเหตุ'}`;
        }).join('; ')
      : '-';
    tableData.push([`${sys.num} ${sys.name}`, faults.length ? 'ขัดข้อง' : 'ปกติ', detail]);
  });
  body.appendTable(tableData);
  body.appendParagraph('เหตุการณ์อื่น ๆ: ' + (payload.otherRemarks || '-'));
  doc.saveAndClose();

  const file = DriveApp.getFileById(doc.getId());
  const pdfBlob = file.getAs(MimeType.PDF).setName(`รายงานรับส่งเวร_${payload.date}.pdf`);

  MailApp.sendEmail({
    to: recipient,
    subject: `รายงานรับ-ส่งเวรประจำวัน ${payload.date}`,
    body: 'เรียน ผู้บังคับบัญชา\n\nแนบไฟล์รายงานรับ-ส่งเวรประจำวันมาพร้อมอีเมลฉบับนี้ครับ/ค่ะ',
    attachments: [pdfBlob],
  });

  file.setTrashed(true); // keep Drive clean — the PDF now lives in the sent email
  setCommanderEmail(recipient); // remember for next time the form loads

  return { ok: true, message: `ส่งอีเมลพร้อมไฟล์ PDF ไปยัง ${recipient} แล้ว` };
}
