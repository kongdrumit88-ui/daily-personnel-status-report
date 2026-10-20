const SHEET_URL='https://script.google.com/macros/s/AKfycbz8DchrDN8rms4Xy7ogH_ATLg3sT0vk_xS0OHk6DYPxQ1QtO47GkdiQO7x1gI7Smro9/exec';
const MNAMES=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const MNAMES_FY=['ต.ค.','พ.ย.','ธ.ค.','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.'];
const DAYNAMES=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];

let LEAVE_DATA=[];       // sheet DATA
let EMPLOYEE_LIST=[];    // sheet รายชื่อพนักงาน [{name, note}]
let TOTAL_STRENGTH=0;
let RAW_DATA=null;       // {data, employees} ดิบจาก Apps Script ไว้ป้อนมุมมองปฏิทิน
let monthCal=null, dayCal=null;

/* ── date helpers ── */
function parseAnyDate(val){
  if(val===null||val===undefined||val==='')return null;
  const s=String(val).trim();
  const m1=s.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if(m1){
    // Sheets encodes Thai-calendar midnight as "YYYY-MM-DDT17:00:00.000Z" (UTC)
    // Adding 7 hours gives the correct Thailand local date
    let y=parseInt(m1[1]);if(y>2400)y-=543;
    const ceIso=s.replace(/^\d{4}/,String(y));
    const dt=new Date(ceIso); // parse as UTC
    // Add 7h to get Thailand local time, then extract date
    const thMs=dt.getTime()+7*3600*1000;
    const th=new Date(thMs);
    return new Date(th.getUTCFullYear(),th.getUTCMonth(),th.getUTCDate(),12,0,0);
  }
  if(/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)){const p=s.split('/');let y=parseInt(p[2]);if(y>2400)y-=543;return new Date(y,parseInt(p[1])-1,parseInt(p[0]),12,0,0)}
  if(!isNaN(val)&&Number(val)>1)return new Date(Math.round((Number(val)-25569)*86400*1000));
  return null;
}
function toThai(dt){if(!dt)return'';return`${dt.getDate()}/${dt.getMonth()+1}/${dt.getFullYear()+543}`}
function fmtShort(s){const p=String(s).split('/');if(p.length<2)return s;return`${parseInt(p[0])} ${MNAMES[parseInt(p[1])-1]}`}
function fyRange(fy){const y=parseInt(fy)-543;return{start:new Date(y-1,9,1,0,0,0),end:new Date(y,8,30,23,59,59)}}
function getDIM(y,m){return new Date(y,m+1,0).getDate()}
function toYMD(d){return d.getFullYear()*10000+d.getMonth()*100+d.getDate()}
function isOnLeaveOn(row,date){
  if(!row.startDate||!row.endDate)return false;
  const d=toYMD(date);
  return d>=toYMD(row.startDate)&&d<=toYMD(row.endDate);
}
function getMonthsInFY(fy){const y=parseInt(fy)-543;return Array.from({length:12},(_,i)=>{const m=(9+i)%12;return{label:MNAMES_FY[i],month:m,year:m>=9?y-1:y}})}

/* ── ตัดคำนำหน้ายศ เพื่อจับคู่คนเดียวกันที่ยศเปลี่ยนระหว่างปี (เช่น จ.ต. -> จ.ท.) ── */
const RANK_RE=/^(?:พ\.อ\.อ\.|พ\.อ\.ท\.|พ\.อ\.ต\.|จ\.อ\.อ\.|จ\.อ\.ท\.|จ\.อ\.ต\.|จ\.อ\.|จ\.ท\.|จ\.ต\.|น\.อ\.|น\.ท\.|น\.ต\.|ร\.อ\.|ร\.ท\.|ร\.ต\.|น\.ส\.|นาย|นาง|หญิง)\s*/;
function stripRank(name){
  let s=String(name||'').trim(),prev;
  do{prev=s;s=s.replace(RANK_RE,'').replace(/\s+/g,' ').trim()}while(s!==prev);
  return s;
}
/* ── ลำดับชั้นยศ (สูง→ต่ำ) สำหรับเรียงตารางสรุปรายบุคคล — ปรับลำดับได้ถ้าไม่ตรงกับหน่วยจริง ── */
const RANK_ORDER=['น.อ.','น.ท.','น.ต.','ร.อ.','ร.ท.','ร.ต.','พ.อ.อ.','พ.อ.ท.','พ.อ.ต.','จ.อ.อ.','จ.อ.ท.','จ.อ.ต.','จ.อ.','จ.ท.','จ.ต.','นาย','นาง','น.ส.'];
function rankSeniority(name){
  const s=String(name||'').trim();
  for(let i=0;i<RANK_ORDER.length;i++){if(s.startsWith(RANK_ORDER[i]))return i}
  return RANK_ORDER.length;
}

/* ── status ── */
function setStatus(state,msg){
  const d=document.getElementById('statusDot');
  d.className='dot'+(state==='loading'?' loading':state==='error'?' error':'');
  document.getElementById('statusText').textContent=msg;
}

/* ── load data ── */
async function loadData(){
  setStatus('loading','กำลังดึงข้อมูลจาก Google Sheets...');
  document.getElementById('loadingOverlay').style.display='block';
  document.getElementById('mainContent').style.display='none';
  try{
    const res=await fetch(SHEET_URL);
    if(!res.ok)throw new Error('HTTP '+res.status);
    const raw=await res.json();

    // Sheet DATA (index 0 assumed or we find by header)
    // Raw is array of arrays; first row = header
    // We expect multiple sheets if the Apps Script returns multiple,
    // but standard doGet returns active sheet only.
    // Handle both single-sheet and multi-sheet responses
    // รองรับทั้ง format เดิม (array) และ format ใหม่ {data:[], employees:[]}
    let dataRows=[], empRows=[];
    if(raw && !Array.isArray(raw) && raw.data && raw.employees){
      // format ใหม่จาก Apps Script ที่ส่ง 2 ชีต
      dataRows = raw.data;
      empRows  = raw.employees;
      RAW_DATA = raw;
    } else if(Array.isArray(raw)){
      dataRows = raw;
      RAW_DATA = {data:raw, employees:[]};
    }

    // ชีตรายชื่อพนักงาน: col A = ชื่อเต็ม(มียศ), col B = หมายเหตุ, col E = ชื่อ-นามสกุล(ไม่มียศ)
    // ใช้ col E เป็นกุญแจจับคู่คนเดียวกันที่ยศเปลี่ยนไปตามกาลเวลา แล้วแสดงยศปัจจุบัน (col A) แทน
    const empKeyMap=new Map();
    if(empRows.length>1){
      EMPLOYEE_LIST=empRows.slice(1)
        .filter(r=>r[0]&&String(r[0]).trim()!=='')
        .map(r=>{
          const fullName=String(r[0]).trim();
          const key=String(r[4]||'').trim()||stripRank(fullName);
          empKeyMap.set(key,fullName);
          return{name:fullName,note:String(r[1]||'').trim()};
        });
    }

    LEAVE_DATA=dataRows.slice(1).filter(r=>r[1]&&String(r[1]).trim()!=='').map(r=>{
      const rawName=String(r[1]||'').trim();
      const name=empKeyMap.get(stripRank(rawName))||rawName;
      return{
        recDate:parseAnyDate(r[0]),recStr:toThai(parseAnyDate(r[0])),
        name,pos:String(r[2]||'').trim(),
        type:String(r[3]||'').trim().replace(/\s+/g,' '),
        startDate:parseAnyDate(r[4]),startStr:toThai(parseAnyDate(r[4])),
        endDate:parseAnyDate(r[5]),endStr:toThai(parseAnyDate(r[5])),
        days:parseInt(r[6])||0
      };
    }).filter(r=>r.recDate&&r.name&&r.type&&r.startDate&&r.endDate);

    if(!(empRows.length>1)){
      // fallback: unique names from leave data (ไม่มีหมายเหตุ)
      const names=[...new Set(LEAVE_DATA.map(r=>r.name))];
      EMPLOYEE_LIST=names.map(n=>({name:n,note:''}));
    }
    TOTAL_STRENGTH=EMPLOYEE_LIST.length;

    const now=new Date();
    document.getElementById('footerDate').textContent=
      `${now.getDate()} ${MNAMES[now.getMonth()]} ${now.getFullYear()+543} เวลา ${now.getHours()}:${String(now.getMinutes()).padStart(2,'0')} น.`;
    setStatus('ok',`โหลดสำเร็จ · ${LEAVE_DATA.length} รายการลา · กำลังพล ${TOTAL_STRENGTH} นาย`);
    document.getElementById('loadingOverlay').style.display='none';
    document.getElementById('mainContent').style.display='block';
    render();
    initCalendars();
  }catch(e){
    setStatus('error','โหลดไม่สำเร็จ: '+e.message);
    document.getElementById('loadingOverlay').textContent='❌ '+e.message+' — กด 🔄 เพื่อลองใหม่';
  }
}

/* ── month/day selects ── */
function updateMonthSelect(){
  const fy=document.getElementById('fy').value;
  const months=getMonthsInFY(fy);
  const fm=document.getElementById('fm');
  const prev=fm.value?JSON.parse(fm.value):null;
  fm.innerHTML='';let sel=-1;
  months.forEach((m,i)=>{const o=document.createElement('option');o.value=JSON.stringify({month:m.month,year:m.year});o.text=m.label;fm.appendChild(o);if(prev&&prev.month===m.month&&prev.year===m.year)sel=i});
  if(sel>=0)fm.selectedIndex=sel;
  updateDaySelect();
}
function updateDaySelect(){
  const mv=JSON.parse(document.getElementById('fm').value);
  const days=getDIM(mv.year,mv.month);
  const fd=document.getElementById('fd');
  const prev=parseInt(fd.value)||1;
  fd.innerHTML='';
  for(let d=1;d<=days;d++){const o=document.createElement('option');o.value=d;o.text=d;fd.appendChild(o)}
  fd.value=Math.min(prev,days);render();
}
document.getElementById('fm').addEventListener('change',updateDaySelect);

/* เผื่อยังไม่ถึงปีงบประมาณปัจจุบันใน <select id="fy"> (ลืมเพิ่ม option ไว้ล่วงหน้า) ให้เติมเองอัตโนมัติ */
function ensureFyOption(fy){
  const fyEl=document.getElementById('fy');
  if([...fyEl.options].some(o=>parseInt(o.value)===fy))return;
  const o=document.createElement('option');
  o.value=String(fy);
  o.text=`${fy} (ต.ค.${String(fy-1).slice(-2)}–ก.ย.${String(fy).slice(-2)})`;
  fyEl.appendChild(o);
}
function setDefaultToToday(){
  const now=new Date();
  const nowM=now.getMonth(),nowY=now.getFullYear(),thaiY=nowY+543;
  let fy=nowM>=9?thaiY+1:thaiY;
  const fyEl=document.getElementById('fy');
  const maxExisting=Math.max(...[...fyEl.options].map(o=>parseInt(o.value)));
  for(let y=maxExisting+1;y<=fy;y++)ensureFyOption(y);
  for(let i=0;i<fyEl.options.length;i++){if(parseInt(fyEl.options[i].value)===fy){fyEl.selectedIndex=i;break}}
  const months=getMonthsInFY(String(fy));
  const fm=document.getElementById('fm');fm.innerHTML='';
  months.forEach(m=>{const o=document.createElement('option');o.value=JSON.stringify({month:m.month,year:m.year});o.text=m.label;fm.appendChild(o)});
  const tv=JSON.stringify({month:nowM,year:nowY});
  for(let i=0;i<fm.options.length;i++){if(fm.options[i].value===tv){fm.selectedIndex=i;break}}
  const days=getDIM(nowY,nowM);
  const fd=document.getElementById('fd');fd.innerHTML='';
  for(let d=1;d<=days;d++){const o=document.createElement('option');o.value=d;o.text=d;fd.appendChild(o)}
  fd.value=now.getDate();
}

/* ── today display ── */
function setTodayDisplay(){
  const now=new Date();
  document.getElementById('todayDisplay').textContent=`${now.getDate()} ${MNAMES[now.getMonth()]} ${now.getFullYear()+543}`;
  document.getElementById('todayDayName').textContent=`วัน${DAYNAMES[now.getDay()]}`;
}

/* ── badge helper ── */
function badgeCls(t){
  const n=t.replace(/\s+/g,'');
  if(n==='ลาพักผ่อน')return'badge bv';
  if(n==='ลาป่วย')return'badge bs';
  if(n==='ลากิจ')return'badge bp';
  if(n==='ขออนุญาต')return'badge bo';
  if(n==='มาสาย')return'badge bl';
  return'badge bv';
}

/* ── top3 helper (count by days in month) ── */
function calcTop3(fy,mv,type){
  const range=fyRange(fy);
  const ms=new Date(mv.year,mv.month,1),me=new Date(mv.year,mv.month+1,0);
  const pm={};
  LEAVE_DATA.forEach(r=>{
    if(r.type.replace(/\s+/g,'')!==type.replace(/\s+/g,''))return;
    if(!r.recDate||r.recDate<range.start||r.recDate>range.end)return;
    for(let d=new Date(r.startDate);d<=r.endDate;d.setDate(d.getDate()+1)){
      const dd=new Date(d.getFullYear(),d.getMonth(),d.getDate());
      if(dd>=ms&&dd<=me)pm[r.name]=(pm[r.name]||0)+1;
    }
  });
  return Object.entries(pm).sort((a,b)=>b[1]-a[1]).slice(0,3);
}

/* ── main render ── */
function render(){
  if(!LEAVE_DATA.length&&TOTAL_STRENGTH===0)return;
  const fy=document.getElementById('fy').value;
  const mv=JSON.parse(document.getElementById('fm').value);
  const day=parseInt(document.getElementById('fd').value);
  const selDate=new Date(mv.year,mv.month,day,12,0,0);
  const fyR=fyRange(fy);
  const moL=`${MNAMES[mv.month]} ${mv.year+543}`;
  const thD=`${day} ${MNAMES[mv.month]} ${mv.year+543}`;

  /* filter daily leave */
  const fyStart=toYMD(fyR.start), fyEnd=toYMD(fyR.end);
  const daily=LEAVE_DATA.filter(r=>{
    if(!r.recDate)return false;
    const rd=toYMD(r.recDate);
    return rd>=fyStart&&rd<=fyEnd&&isOnLeaveOn(r,selDate);
  });
  console.log('Daily leave total:', daily.length, daily.map(r=>r.name+'/'+r.type));

  const byType=t=>[...new Set(daily.filter(r=>r.type.replace(/\s+/g,'')===t.replace(/\s+/g,'')).map(r=>r.name))];
  const vN=byType('ลาพักผ่อน');
  const sN=byType('ลาป่วย');
  const pN=byType('ลากิจ');
  const aN=byType('ขออนุญาต');
  const lN=byType('มาสาย');
  // ลาที่หักออกจากปฏิบัติงานประจำวัน: พักผ่อน/กิจ/ป่วย/ขออนุญาต — มาสายไม่นับ เพราะมาสายยังมาทำงาน ไม่ใช่ขาดงานเต็มวัน
  const total=vN.length+sN.length+pN.length+aN.length;
  // จำนวนจำหน่าย (อยู่ในช่วงวันที่ของรายชื่อจำหน่าย/ออกราชการ ณ วันนี้)
  const dischargedCount=window.DischargedRoster?DischargedRoster.activeCount(selDate):0;
  if(window.DischargedRoster)DischargedRoster.setViewDate(selDate);
  // ปฏิบัติงาน = ทั้งหมด - ลา - จำหน่าย
  const onDuty=TOTAL_STRENGTH-total-dischargedCount;
  const pct=TOTAL_STRENGTH>0?((total/TOTAL_STRENGTH)*100).toFixed(1):'0.0';

  /* 1-3 metric cards */
  document.getElementById('mrow').innerHTML=`
    <div class="mc"><div class="mc-lbl">👥 กำลังพลทั้งหมด</div><div class="mc-val">${TOTAL_STRENGTH}</div><div class="mc-sub">นาย (ตามรายชื่อพนักงาน)</div></div>
    <div class="mc"><div class="mc-lbl">✅ ปฏิบัติงานประจำวัน</div><div class="mc-val">${onDuty}</div><div class="mc-sub">นาย · ${thD} (หักลา ${total} + จำหน่าย ${dischargedCount})</div></div>
    <div class="mc mc-alert"><div class="mc-lbl">📅 ลาประจำวัน</div><div class="mc-val">${total}</div><div class="mc-sub">นาย · คิดเป็น ${pct}% ของกำลังพลทั้งหมด</div></div>`;

  /* top3 data */
  const top3sick=calcTop3(fy,mv,'ลาป่วย');
  const top3perm=calcTop3(fy,mv,'ขออนุญาต');
  const top3late=calcTop3(fy,mv,'มาสาย');
  const top3sickN=top3sick.map(([n])=>n);
  const top3permN=top3perm.map(([n])=>n);
  const top3lateN=top3late.map(([n])=>n);

  /* 4-8 leave cards */
  const nl=(names,redList,cls)=>names.length
    ?names.map(n=>`<span class="${redList&&redList.includes(n)?cls:''}">${n}</span>`).join('<br>')
    :'<span style="color:#aaa;font-size:11px;font-style:italic">— ไม่มี —</span>';

  document.getElementById('lrow').innerHTML=`
    <div class="lcard"><div class="lcard-hdr"><span class="lcard-type">🏖 ลาพักผ่อน</span><span class="lcard-count">${vN.length} คน</span></div><div class="name-list">${nl(vN,null,'')}</div></div>
    <div class="lcard"><div class="lcard-hdr"><span class="lcard-type">📋 ลากิจ</span><span class="lcard-count">${pN.length} คน</span></div><div class="name-list">${nl(pN,null,'')}</div></div>
    <div class="lcard sick"><div class="lcard-hdr"><span class="lcard-type">🤒 ลาป่วย</span><span class="lcard-count">${sN.length} คน</span></div><div class="name-list">${nl(sN,top3sickN,'name-red')}</div></div>
    <div class="lcard perm"><div class="lcard-hdr"><span class="lcard-type">🚪 ขออนุญาต</span><span class="lcard-count">${aN.length} คน</span></div><div class="name-list">${nl(aN,top3permN,'name-red')}</div></div>
    <div class="lcard late"><div class="lcard-hdr"><span class="lcard-type">⏰ มาสาย</span><span class="lcard-count">${lN.length} คน</span></div><div class="name-list">${nl(lN,top3lateN,'name-darkred')}</div></div>`;

  /* top3 panels */
  const top3HTML=(title,data,nameCls)=>`
    <div class="top3-card">
      <div class="top3-hdr">${title} ประจำเดือน ${moL}</div>
      ${data.length?data.map(([n,d],i)=>`<div class="top3-row"><span class="top3-rank">${i+1}</span><span class="${nameCls}" style="flex:1">${n}</span><span style="font-size:11px;color:#888">${d} วัน</span></div>`).join('')
      :'<span style="color:#aaa;font-size:11px;font-style:italic">ไม่มีข้อมูล</span>'}
    </div>`;
  document.getElementById('top3wrap').innerHTML=
    top3HTML('🏆 ลาป่วยสูงสุด 3 อันดับ',top3sick,'name-red')+
    top3HTML('🏆 ขออนุญาตสูงสุด 3 อันดับ',top3perm,'name-red')+
    top3HTML('🔴 มาสายสูงสุด 3 อันดับ',top3late,'name-darkred');

  renderAnnual(fy,fyR); // ต้องเรียกก่อนตารางรายเดือน เพราะข้างล่างมี early return เมื่อเดือนที่เลือกไม่มีข้อมูล

  /* Monthly table — รวมรายการที่ "ช่วงวันลาทับกับเดือนที่เลือก" ไม่ใช่แค่ startDate อยู่ในเดือนนั้น
     กันตกรายการลายาวที่คร่อมข้ามเดือน (เช่น เริ่ม มิ.ย. ยาวถึง ส.ค. ต้องโผล่ในตาราง ก.ค. ด้วย) */
  const monStart=new Date(mv.year,mv.month,1);
  const monEnd=new Date(mv.year,mv.month+1,0);
  const monStartY=toYMD(monStart),monEndY=toYMD(monEnd);
  const monthly=LEAVE_DATA.filter(r=>r.startDate&&r.endDate&&r.startDate>=fyR.start&&r.startDate<=fyR.end&&toYMD(r.startDate)<=monEndY&&toYMD(r.endDate)>=monStartY);

  if(!monthly.length){
    document.getElementById('monthlyBody').innerHTML=`<tr><td colspan="6" class="empty-cell">ไม่มีข้อมูลการลาในเดือนนี้</td></tr>`;
    document.getElementById('monthlyFoot').innerHTML='';
    return;
  }

  const pMap={};
  monthly.forEach(r=>{
    if(!pMap[r.name])pMap[r.name]={name:r.name,entries:[]};
    pMap[r.name].entries.push(r);
  });

  const mRows=Object.values(pMap).map(p=>{
    const totalDays=p.entries.reduce((s,e)=>s+e.days,0);
    return{...p,totalDays};
  }).sort((a,b)=>b.totalDays-a.totalDays);

  const tPeople=mRows.length;
  const tCount=mRows.reduce((s,r)=>s+r.entries.length,0);
  const tDays=mRows.reduce((s,r)=>s+r.totalDays,0);

  const isSpecial=t=>['ขออนุญาต','มาสาย'].some(s=>t.replace(/\s+/g,'')=== s.replace(/\s+/g,''));

  document.getElementById('monthlyBody').innerHTML=mRows.map((r,i)=>{
    const types=[...new Set(r.entries.map(e=>e.type))];
    const typeBadges=types.map(t=>`<span class="${badgeCls(t)}">${t}</span>`).join(' ');
    const hasSpecial=types.some(t=>isSpecial(t));
    const count=r.entries.length;
    const ranges=r.entries.map(e=>{
      const same=e.startStr===e.endStr;
      const lbl=same?fmtShort(e.startStr):`${fmtShort(e.startStr)}–${fmtShort(e.endStr)}`;
      const cls=isSpecial(e.type)?'name-red':'';
      const crossesMonth=toYMD(e.startDate)<monStartY||toYMD(e.endDate)>monEndY;
      const crossTag=crossesMonth?' <span style="font-size:9px;color:#8a99a8" title="ช่วงลานี้ยาวเกินเดือนที่เลือก จำนวนวันที่แสดงคือยอดรวมทั้งช่วง ไม่ใช่เฉพาะเดือนนี้">↔️คร่อมเดือน</span>':'';
      return`<span class="${cls}" style="font-size:11px">${lbl} <span class="${badgeCls(e.type)}" style="font-size:10px">${e.days}ว.</span>${crossTag}</span>`;
    }).join('<br>');
    const nameClass=hasSpecial?'name-col name-red':'name-col';
    return`<tr>
      <td class="rank-cell">${i+1}</td>
      <td class="${nameClass}">${r.name}</td>
      <td>${typeBadges}</td>
      <td class="num">${count}</td>
      <td class="num">${r.totalDays}</td>
      <td style="line-height:1.8">${ranges}</td>
    </tr>`;
  }).join('');

  document.getElementById('monthlyFoot').innerHTML=`<tr class="summary-row">
    <td colspan="2" style="text-align:right;padding-right:10px">รวม ${tPeople} คน</td>
    <td></td>
    <td class="num">${tCount}</td>
    <td class="num">${tDays}</td>
    <td style="font-size:11px;color:#185FA5">วันลาทั้งสิ้น ${tDays} วัน จาก ${tPeople} คน</td>
  </tr>`;

  if(dayCal){
    dayCal.setDate(selDate);
  }
}

/* ── นับ "วันทำการ" ในช่วงวันที่ (ไม่นับ ส-อา และวันหยุดราชการ) สำหรับ ลาพักผ่อน/ลากิจ/ลาป่วย ── */
function getHolidaySet(){
  const list=window.HolidayManager?HolidayManager.getDatesForCalendar():(window.RTAF_HOLIDAYS||[]);
  return new Set(list.map(d=>toYMD(d)));
}
function countWorkdays(start,end,holSet){
  let n=0;
  for(let d=new Date(start);d<=end;d.setDate(d.getDate()+1)){
    const dow=d.getDay();
    if(dow!==0&&dow!==6&&!holSet.has(toYMD(d)))n++;
  }
  return n;
}

/* ── สรุปวันลารายบุคคลประจำปีงบประมาณ (ไม่รวม "มาสาย" ในยอดรวม เพราะมาสายไม่ใช่วันขาดงาน
   ลาพักผ่อน/ลากิจ/ลาป่วย นับเฉพาะวันทำการ ตัด ส-อา และวันหยุดราชการออก) ── */
function onAnnualFyChange(){
  document.getElementById('fy').value=document.getElementById('annualFySel').value;
  updateMonthSelect();
}
function renderAnnual(fy,fyR){
  document.getElementById('annualTitle').textContent=`🧾 สรุปการลารายบุคคลประจำปีงบประมาณ ${fy}`;
  const annualFySel=document.getElementById('annualFySel');
  if(!annualFySel.options.length)annualFySel.innerHTML=document.getElementById('fy').innerHTML;
  annualFySel.value=fy;
  const fyStartY=toYMD(fyR.start),fyEndY=toYMD(fyR.end);
  const inFY=LEAVE_DATA.filter(r=>r.startDate&&r.endDate&&toYMD(r.startDate)<=fyEndY&&toYMD(r.endDate)>=fyStartY);
  const holSet=getHolidaySet();

  const pMap={};
  inFY.forEach(r=>{
    if(!pMap[r.name])pMap[r.name]={name:r.name,vac:0,per:0,sick:0,perm:0,late:0};
    const t=r.type.replace(/\s+/g,'');
    const workdays=()=>countWorkdays(r.startDate,r.endDate,holSet);
    if(t==='ลาพักผ่อน')pMap[r.name].vac+=workdays();
    else if(t==='ลากิจ')pMap[r.name].per+=workdays();
    else if(t==='ลาป่วย')pMap[r.name].sick+=workdays();
    else if(t==='ขออนุญาต')pMap[r.name].perm+=r.days;
    else if(t==='มาสาย')pMap[r.name].late+=r.days;
  });

  const rows=Object.values(pMap)
    .map(p=>({...p,total:p.vac+p.per+p.sick+p.perm}))
    .filter(p=>p.total>0) // แสดงเฉพาะคนที่มีวันลาอย่างน้อย 1 วัน (ไม่นับมาสายเป็นวันลา)
    .sort((a,b)=>rankSeniority(a.name)-rankSeniority(b.name)||a.name.localeCompare(b.name,'th'));

  if(!rows.length){
    document.getElementById('annualBody').innerHTML=`<tr><td colspan="8" class="empty-cell">ไม่มีข้อมูลการลาในปีงบประมาณนี้</td></tr>`;
    document.getElementById('annualFoot').innerHTML='';
    return;
  }

  document.getElementById('annualBody').innerHTML=rows.map((r,i)=>`
    <tr>
      <td class="rank-cell">${i+1}</td>
      <td class="name-col">${r.name}</td>
      <td class="num">${r.vac||''}</td>
      <td class="num">${r.per||''}</td>
      <td class="num">${r.sick||''}</td>
      <td class="num">${r.perm||''}</td>
      <td class="num">${r.late||''}</td>
      <td class="num" style="font-weight:600;color:#0C447C">${r.total}</td>
    </tr>`).join('');

  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  document.getElementById('annualFoot').innerHTML=`<tr class="summary-row">
    <td colspan="2" style="text-align:right;padding-right:10px">รวม ${rows.length} คน</td>
    <td class="num">${sum('vac')}</td>
    <td class="num">${sum('per')}</td>
    <td class="num">${sum('sick')}</td>
    <td class="num">${sum('perm')}</td>
    <td class="num">${sum('late')}</td>
    <td class="num">${sum('total')}</td>
  </tr>`;
}

/* ── tabs & calendar views ── */
function initCalendars(){
  if(!RAW_DATA)return;
  const holidays=window.HolidayManager?HolidayManager.getDatesForCalendar():(window.RTAF_HOLIDAYS||[]);
  const built=PersonnelCalendar.build(RAW_DATA,holidays);
  monthCal=PersonnelCalendar.init({mount:'#calendarMonth',raw:RAW_DATA,built});
  dayCal=PersonnelCalendar.mountDay({mount:'#calendarDay',raw:RAW_DATA,built,date:new Date()});
  document.getElementById('icsExportBtn').onclick=()=>PersonnelCalendar.downloadICS(RAW_DATA,'ใบลา-กำลังพล.ics');
  document.getElementById('holidayManageBtn').onclick=()=>HolidayManager.openPanel();
}
window.addEventListener('rtaf-holidays-changed',()=>initCalendars());
function showTab(name){
  ['overview','month','day','annual'].forEach(t=>{
    document.getElementById('tab-'+t).style.display=t===name?'block':'none';
    document.getElementById('tabBtn-'+t).classList.toggle('active',t===name);
  });
}

/* ── init ── */
setTodayDisplay();
setDefaultToToday();
loadData();
DischargedRoster.init({mount:'#dischargedRoster',onChange:()=>render(),getEmployees:()=>EMPLOYEE_LIST});
