import './style.css';
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const configured = url && anonKey && !url.includes('YOUR_PROJECT');
const supabase = configured ? createClient(url, anonKey) : null;
const app = document.querySelector('#app');

const SURAHS = 'الفاتحة،البقرة،آل عمران،النساء،المائدة،الأنعام،الأعراف،الأنفال،التوبة،يونس،هود،يوسف،الرعد،إبراهيم،الحجر،النحل،الإسراء،الكهف،مريم،طه،الأنبياء،الحج،المؤمنون،النور،الفرقان،الشعراء،النمل،القصص،العنكبوت،الروم،لقمان،السجدة،الأحزاب،سبأ،فاطر،يس،الصافات،ص،الزمر،غافر،فصلت،الشورى،الزخرف،الدخان،الجاثية،الأحقاف،محمد،الفتح،الحجرات،ق،الذاريات،الطور،النجم،القمر،الرحمن،الواقعة،الحديد،المجادلة،الحشر،الممتحنة،الصف،الجمعة،المنافقون،التغابن،الطلاق،التحريم،الملك،القلم،الحاقة،المعارج،نوح،الجن،المزمل،المدثر،القيامة،الإنسان،المرسلات،النبأ،النازعات،عبس،التكوير،الانفطار،المطففين،الانشقاق،البروج،الطارق،الأعلى،الغاشية،الفجر،البلد،الشمس،الليل،الضحى،الشرح،التين،العلق،القدر،البينة،الزلزلة،العاديات،القارعة،التكاثر،العصر،الهمزة،الفيل،قريش،الماعون،الكوثر،الكافرون،النصر،المسد،الإخلاص،الفلق،الناس'.split('،');
const STATUS = { present: 'حاضر', absent: 'غائب', late: 'متأخر', excused: 'معذور' };

let session = null;
let data = { settings: null, groups: [], students: [], attendance: [], memorization: [], points: [], messages: [] };
let tab = 'home';
let notice = '';
let parentCode = sessionStorage.getItem('parent_code') || '';
let parentView = null;
let parentLoadSeq = 0;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (v) => v ? new Intl.DateTimeFormat('ar-DZ', { dateStyle: 'medium' }).format(new Date(v)) : '';
const studentName = (id) => data.students.find(s => s.id === id)?.full_name || 'تلميذ';
const pointsTotal = (id) => data.points.filter(p => p.student_id === id).reduce((a, p) => a + p.amount, 0);

function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8); crypto.getRandomValues(bytes);
  const raw = [...bytes].map(b => chars[b % chars.length]).join('');
  return `${raw.slice(0,4)}-${raw.slice(4)}`;
}
function normalizeCode(v) {
  const raw = String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).toUpperCase().replace(/[^A-Z2-9]/g, '');
  return raw.length === 8 ? `${raw.slice(0,4)}-${raw.slice(4)}` : raw;
}
function shell(title, subtitle, body, tabs = '') {
  app.innerHTML = `<main class="wrap">
    <section class="hero"><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></section>
    ${notice ? `<div class="${notice.startsWith('خطأ') ? 'error' : 'success'}">${esc(notice)}</div>` : ''}
    ${body}</main>${tabs}`;
  notice = '';
}
function needConfig() {
  shell('مدرسة التعليم القرآني', 'التطبيق جاهز، وينقص ربطه بـ Supabase',
    `<section class="card"><h2>الإعداد غير مكتمل</h2><p>ضع <b>VITE_SUPABASE_URL</b> و<b>VITE_SUPABASE_ANON_KEY</b> في ملف <b>.env</b> محليًا أو في إعدادات Vercel/Cloudflare، ثم أعد النشر.</p><p class="muted">اتبع README.md خطوة بخطوة. لا تضع service_role key في الواجهة أبدًا.</p></section>`);
}

function landing() {
  shell('مدرسة التعليم القرآني', 'متابعة الحضور والحفظ والنقاط والتواصل مع الأولياء', `
    <section class="choice">
      <button id="go-parent">👨‍👩‍👧 دخول الولي بالكود</button>
      <button id="go-teacher">📖 دخول المعلم</button>
    </section>
    <section class="card"><p>الولي يحتاج فقط الكود الخاص بابنه. المعلم يدخل بالبريد وكلمة السر التي ينشئها في Supabase.</p></section>`);
  document.querySelector('#go-parent').onclick = () => parentLogin();
  document.querySelector('#go-teacher').onclick = () => teacherLogin();
}

function parentLogin(error = '') {
  if (typeof error !== 'string') error = '';
  shell('متابعة وليّ التلميذ', 'أدخل كود ابنك الخاص', `
    <section class="card">
      ${error ? `<div class="error">${esc(error)}</div>` : ''}
      <label>كود الولي</label>
      <input id="code" dir="ltr" autocomplete="off" placeholder="ABCD-2345" value="${esc(parentCode)}" style="text-align:center;font-size:22px;letter-spacing:2px">
      <p class="muted">يقبل الحروف الصغيرة والأرقام العربية.</p>
      <button class="btn" id="enter" style="width:100%">دخول</button>
      <button class="btn secondary" id="back" style="width:100%;margin-top:9px">رجوع</button>
    </section>`);
  const input = document.querySelector('#code');
  input.oninput = () => { input.value = normalizeCode(input.value); };
  document.querySelector('#back').onclick = () => { parentLoadSeq++; landing(); };
  document.querySelector('#enter').onclick = async () => {
    parentCode = normalizeCode(input.value);
    await loadParent();
  };
  if (parentCode && !error) loadParent();
}

async function loadParent() {
  const seq = ++parentLoadSeq;
  const { data: result, error } = await supabase.rpc('get_parent_view', { p_code: parentCode });
  if (seq !== parentLoadSeq) return;
  if (error || !result?.ok) return parentLogin(result?.error || 'تعذّر الاتصال، تأكد من الإنترنت وحاول مجددًا');
  parentView = result;
  sessionStorage.setItem('parent_code', parentCode);
  renderParent();
}

function renderParent() {
  const v = parentView;
  const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - 6);
  const weekAyahs = v.memorization.filter(m => new Date(m.day) >= weekStart)
    .reduce((a, m) => a + (m.ayah_to - m.ayah_from + 1), 0);
  const goal = v.school.weekly_goal_ayahs || 20;
  shell(v.school.school_name, `${v.school.teacher_name ? 'المعلم: ' + v.school.teacher_name + ' • ' : ''}${v.student.full_name}${v.student.group_name ? ' • ' + v.student.group_name : ''}`, `
    <div class="grid">
      <div class="stat"><b>${v.points_total}</b>مجموع النقاط</div>
      <div class="stat"><b>${v.attendance.filter(a => a.status === 'present').length}</b>حضور مسجل</div>
      <div class="stat"><b>${weekAyahs}/${goal}</b>آيات هذا الأسبوع</div>
    </div>
    <section class="card"><h2>الحفظ</h2>${v.memorization.length ? v.memorization.map(m => `
      <div class="item"><b>سورة ${esc(m.surah)}</b> — الآيات ${m.ayah_from} إلى ${m.ayah_to}
      <span class="badge">${esc(m.grade)}</span><div class="muted">${fmtDate(m.day)} ${esc(m.note || '')}</div></div>`).join('') : '<p class="muted">لا حفظ مسجل بعد.</p>'}</section>
    <section class="card"><h2>الحضور</h2>${v.attendance.length ? v.attendance.map(a => `
      <div class="item"><b>${STATUS[a.status] || esc(a.status)}</b> — ${fmtDate(a.day)} <span class="muted">${esc(a.note || '')}</span></div>`).join('') : '<p class="muted">لا حضور مسجل بعد.</p>'}</section>
    <section class="card"><h2>النقاط</h2>${v.points.length ? v.points.map(p => `
      <div class="item"><b>${p.amount > 0 ? '+' : ''}${p.amount}</b> ${esc(p.reason)} <span class="muted">${fmtDate(p.created_at)}</span></div>`).join('') : '<p class="muted">لا نقاط بعد.</p>'}</section>
    <section class="card"><h2>مراسلة المعلم</h2>
      <div>${v.messages.length ? v.messages.map(m => `<div class="msg ${m.sender}">${esc(m.body)}<div class="muted" style="font-size:12px">${m.sender === 'parent' ? 'أنت' : 'المعلم'} • ${fmtDate(m.created_at)}</div></div>`).join('') : '<p class="muted">لا رسائل بعد.</p>'}</div>
      <label>رسالتك</label><textarea id="parent-msg" maxlength="2000" placeholder="اكتب رسالتك للمعلم"></textarea>
      <button class="btn" id="send-parent" style="width:100%;margin-top:10px">إرسال</button>
    </section>
    <button class="btn secondary" id="parent-out" style="width:100%">خروج</button>`);
  document.querySelector('#send-parent').onclick = async () => {
    const body = document.querySelector('#parent-msg').value.trim();
    if (!body) return;
    const { data: result, error } = await supabase.rpc('send_parent_message', { p_code: parentCode, p_body: body });
    if (error || !result?.ok) { notice = 'خطأ: ' + (result?.error || 'تعذّر الإرسال'); return renderParent(); }
    notice = 'تم إرسال الرسالة إلى المعلم';
    await loadParent();
  };
  document.querySelector('#parent-out').onclick = () => {
    parentCode = ''; parentView = null; sessionStorage.removeItem('parent_code'); landing();
  };
}

function teacherLogin(error = '') {
  if (typeof error !== 'string') error = '';
  shell('دخول المعلم', 'إدارة المدرسة والطلبة والأولياء', `
    <section class="card">
      ${error ? `<div class="error">${esc(error)}</div>` : ''}
      <label>البريد الإلكتروني</label><input id="email" type="email" dir="ltr" autocomplete="username">
      <label>كلمة السر</label><input id="password" type="password" dir="ltr" autocomplete="current-password">
      <button class="btn" id="login" style="width:100%;margin-top:14px">دخول</button>
      <button class="btn secondary" id="back" style="width:100%;margin-top:9px">رجوع</button>
      <p class="muted">أنشئ حساب المعلم أولًا من Supabase Dashboard كما في README، ولا تشارك كلمة السر.</p>
    </section>`);
  document.querySelector('#back').onclick = () => landing();
  document.querySelector('#login').onclick = async () => {
    const email = document.querySelector('#email').value.trim();
    const password = document.querySelector('#password').value;
    const { data: result, error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) return teacherLogin('البريد أو كلمة السر غير صحيحة');
    session = result.session;
    await loadTeacher();
  };
}

async function loadTeacher() {
  const queries = [
    supabase.from('school_settings').select('*').maybeSingle(),
    supabase.from('groups').select('*').order('created_at'),
    supabase.from('students').select('*').order('full_name'),
    supabase.from('attendance').select('*').order('day', { ascending: false }).limit(500),
    supabase.from('memorization').select('*').order('day', { ascending: false }).limit(500),
    supabase.from('points').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('messages').select('*').order('created_at', { ascending: true }).limit(1000),
  ];
  const results = await Promise.all(queries);
  const failed = results.find(r => r.error);
  if (failed) { notice = 'خطأ في تحميل البيانات: ' + failed.error.message; }
  data.settings = results[0].data || { school_name: 'مدرسة التعليم القرآني', teacher_name: '', weekly_goal_ayahs: 20 };
  data.groups = results[1].data || []; data.students = results[2].data || [];
  data.attendance = results[3].data || []; data.memorization = results[4].data || [];
  data.points = results[5].data || []; data.messages = results[6].data || [];
  renderTeacher();
}

function tabsHtml() {
  const unread = data.messages.filter(m => m.sender === 'parent' && !m.read_by_teacher).length;
  const items = [['home','الرئيسية'],['students','الطلبة'],['attendance','الحضور'],['memorization','الحفظ'],['points','النقاط'],['messages',`الرسائل${unread ? ' ('+unread+')' : ''}`],['settings','الإعدادات']];
  return `<nav class="tabs">${items.map(([id,label]) => `<button data-tab="${id}" class="${tab===id?'active':''}">${label}</button>`).join('')}</nav>`;
}
function studentOptions(selected = '') {
  return data.students.filter(s => s.active).map(s => `<option value="${s.id}" ${s.id===selected?'selected':''}>${esc(s.full_name)}</option>`).join('');
}
function groupOptions(selected = '') {
  return `<option value="">بلا فوج</option>` + data.groups.map(g => `<option value="${g.id}" ${g.id===selected?'selected':''}>${esc(g.name)}</option>`).join('');
}

function teacherBody() {
  if (tab === 'home') {
    const absentRecent = data.students.map(s => ({ s, n: data.attendance.filter(a => a.student_id===s.id && a.status==='absent' && new Date(a.day) > Date.now()-14*864e5).length })).filter(x => x.n >= 3);
    const ranking = [...data.students].sort((a,b) => pointsTotal(b.id)-pointsTotal(a.id)).slice(0,10);
    return `<div class="grid">
      <div class="stat"><b>${data.students.filter(s=>s.active).length}</b>طالب</div>
      <div class="stat"><b>${data.groups.length}</b>فوج</div>
      <div class="stat"><b>${data.attendance.filter(a=>a.day===today()&&a.status==='present').length}</b>حاضر اليوم</div>
      <div class="stat"><b>${data.messages.filter(m=>m.sender==='parent'&&!m.read_by_teacher).length}</b>رسالة جديدة</div></div>
      ${absentRecent.length ? `<section class="card"><h2>تنبيه غياب متكرر</h2>${absentRecent.map(x=>`<div class="item"><b>${esc(x.s.full_name)}</b> غاب ${x.n} مرات في أسبوعين</div>`).join('')}</section>` : ''}
      <section class="card"><h2>لوحة الشرف بالنقاط</h2>${ranking.length ? ranking.map((s,i)=>`<div class="item">${i+1}. <b>${esc(s.full_name)}</b> — ${pointsTotal(s.id)} نقطة</div>`).join('') : '<p class="muted">أضف الطلبة أولًا.</p>'}</section>`;
  }
  if (tab === 'students') return `
    <section class="card"><h2>الأفواج</h2>
      <div class="row"><input id="group-name" placeholder="اسم الفوج"><input id="group-color" type="color" value="#0f766e" style="max-width:80px;padding:5px"><button class="btn" id="add-group">إضافة فوج</button></div>
      ${data.groups.map(g=>`<div class="item"><span class="badge" style="background:${esc(g.color)};color:#fff">${esc(g.name)}</span> ${data.students.filter(s=>s.group_id===g.id).length} طالب
        <button class="btn danger small" data-del-group="${g.id}" style="float:left">حذف</button></div>`).join('') || '<p class="muted">لا أفواج بعد.</p>'}
    </section>
    <section class="card"><h2>تسجيل طالب</h2>
      <label>الاسم الكامل</label><input id="student-name">
      <label>الفوج</label><select id="student-group">${groupOptions()}</select>
      <label>هاتف الولي (اختياري)</label><input id="student-phone" dir="ltr">
      <button class="btn" id="add-student" style="width:100%;margin-top:14px">تسجيل وإنشاء كود الولي</button>
      <label>تسجيل جماعي: اسم في كل سطر</label><textarea id="bulk-names"></textarea>
      <button class="btn secondary" id="add-bulk" style="width:100%">تسجيل الكل في الفوج المختار</button>
    </section>
    <section class="card"><h2>الطلبة وأكواد الأولياء</h2>
      <input id="search" placeholder="ابحث بالاسم">
      <div id="student-list">${studentList('')}</div>
    </section>`;
  if (tab === 'attendance') return `
    <section class="card"><h2>تسجيل الحضور</h2>
      <label>اليوم</label><input id="att-day" type="date" value="${today()}">
      <div id="att-list">${data.students.filter(s=>s.active).map(s=>`<div class="item row"><b>${esc(s.full_name)}</b>
        <select data-att="${s.id}">${Object.entries(STATUS).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></div>`).join('') || '<p class="muted">لا طلبة.</p>'}</div>
      <button class="btn" id="save-att" style="width:100%">حفظ الحضور</button>
    </section>
    <section class="card"><h2>آخر الحضور</h2>${data.attendance.slice(0,50).map(a=>`<div class="item"><b>${esc(studentName(a.student_id))}</b> — ${STATUS[a.status]} — ${fmtDate(a.day)}</div>`).join('')}</section>`;
  if (tab === 'memorization') return `
    <section class="card"><h2>تسجيل الحفظ</h2>
      <label>الطالب</label><select id="mem-student">${studentOptions()}</select>
      <label>السورة</label><select id="mem-surah">${SURAHS.map((s,i)=>`<option>${i+1}. ${s}</option>`).join('')}</select>
      <div class="row"><div><label>من آية</label><input id="mem-from" type="number" min="1" value="1"></div>
      <div><label>إلى آية</label><input id="mem-to" type="number" min="1" value="10"></div></div>
      <label>التقدير</label><select id="mem-grade"><option>ممتاز</option><option>جيد جدًا</option><option>جيد</option><option>يحتاج مراجعة</option></select>
      <label>ملاحظة</label><input id="mem-note">
      <button class="btn" id="save-mem" style="width:100%;margin-top:14px">حفظ</button>
    </section>
    <section class="card"><h2>آخر الحفظ</h2>${data.memorization.slice(0,50).map(m=>`<div class="item"><b>${esc(studentName(m.student_id))}</b> — ${esc(m.surah)} ${m.ayah_from}-${m.ayah_to} <span class="badge">${esc(m.grade)}</span><div class="muted">${fmtDate(m.day)}</div></div>`).join('')}</section>`;
  if (tab === 'points') return `
    <section class="card"><h2>إضافة أو خصم نقاط</h2>
      <label>الطالب</label><select id="point-student">${studentOptions()}</select>
      <label>النقاط (سالب للخصم)</label><input id="point-amount" type="number" value="5">
      <label>السبب</label><input id="point-reason" placeholder="حفظ ممتاز / انضباط...">
      <button class="btn" id="save-point" style="width:100%;margin-top:14px">حفظ النقاط</button>
    </section>
    <section class="card"><h2>الترتيب</h2>${[...data.students].sort((a,b)=>pointsTotal(b.id)-pointsTotal(a.id)).map((s,i)=>`<div class="item">${i+1}. <b>${esc(s.full_name)}</b> — ${pointsTotal(s.id)}</div>`).join('')}</section>`;
  if (tab === 'messages') {
    const byStudent = data.students.map(s => ({ s, msgs: data.messages.filter(m=>m.student_id===s.id) })).filter(x=>x.msgs.length);
    return `<section class="card"><h2>رسائل الأولياء</h2>${byStudent.length ? byStudent.map(({s,msgs})=>`
      <div class="item"><h3>${esc(s.full_name)}</h3>
      ${msgs.map(m=>`<div class="msg ${m.sender}">${esc(m.body)}<div class="muted" style="font-size:12px">${m.sender==='parent'?'الولي':'أنت'} • ${fmtDate(m.created_at)}</div></div>`).join('')}
      <textarea id="reply-${s.id}" maxlength="2000" placeholder="ردك على الولي"></textarea>
      <button class="btn small" data-reply="${s.id}" style="margin-top:8px">إرسال الرد</button></div>`).join('') : '<p class="muted">لا رسائل بعد. أعطِ كل ولي كود ابنه فقط.</p>'}</section>`;
  }
  return `<section class="card"><h2>إعدادات المدرسة</h2>
    <label>اسم المدرسة</label><input id="set-school" value="${esc(data.settings.school_name)}">
    <label>اسم المعلم</label><input id="set-teacher" value="${esc(data.settings.teacher_name)}" placeholder="اكتب اسمك">
    <label>هدف الحفظ الأسبوعي (آيات)</label><input id="set-goal" type="number" min="1" value="${data.settings.weekly_goal_ayahs}">
    <button class="btn" id="save-settings" style="width:100%;margin-top:14px">حفظ الإعدادات</button>
    <button class="btn secondary" id="export" style="width:100%;margin-top:9px">تصدير نسخة احتياطية JSON</button>
    <button class="btn danger" id="logout" style="width:100%;margin-top:9px">تسجيل الخروج</button>
  </section>`;
}
function studentList(q) {
  const list = data.students.filter(s => s.full_name.includes(q));
  return list.length ? list.map(s=>`<div class="item">
    <b>${esc(s.full_name)}</b> <span class="muted">${esc(data.groups.find(g=>g.id===s.group_id)?.name || 'بلا فوج')}</span>
    <div style="margin:8px 0">كود الولي: <span class="code">${esc(s.parent_code)}</span>
    <button class="btn secondary small" data-copy="${esc(s.parent_code)}">نسخ</button>
    <button class="btn secondary small" data-new-code="${s.id}">تجديد الكود</button></div>
    <div class="row"><select data-move="${s.id}">${groupOptions(s.group_id || '')}</select>
    <button class="btn danger small" data-del-student="${s.id}">حذف الطالب</button></div></div>`).join('')
    : '<p class="muted">لا طلبة مطابقين.</p>';
}

async function run(action, success) {
  const { error } = await action();
  if (error) notice = 'خطأ: ' + error.message; else notice = success;
  await loadTeacher();
}
function renderTeacher() {
  shell(data.settings.school_name, data.settings.teacher_name ? `المعلم: ${data.settings.teacher_name}` : 'اكتب اسم المعلم في الإعدادات', teacherBody(), tabsHtml());
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = async () => {
    tab = b.dataset.tab;
    if (tab === 'messages') {
      await supabase.from('messages').update({ read_by_teacher: true }).eq('sender','parent').eq('read_by_teacher', false);
      data.messages.forEach(m => { if (m.sender==='parent') m.read_by_teacher = true; });
    }
    renderTeacher();
  });
  bindTeacher();
}
function bindTeacher() {
  const $ = (s) => document.querySelector(s);
  if (tab === 'students') {
    $('#add-group').onclick = () => run(() => supabase.from('groups').insert({ name: $('#group-name').value.trim(), color: $('#group-color').value }), 'تمت إضافة الفوج');
    document.querySelectorAll('[data-del-group]').forEach(b => b.onclick = () => confirm('حذف الفوج؟ يبقى الطلبة بلا فوج') && run(() => supabase.from('groups').delete().eq('id', b.dataset.delGroup), 'تم حذف الفوج'));
    const addStudents = async (names) => {
      const rows = names.map(n => n.trim()).filter(Boolean).map(full_name => ({
        full_name, group_id: $('#student-group').value || null,
        parent_phone: $('#student-phone')?.value.trim() || null, parent_code: makeCode()
      }));
      if (!rows.length) return;
      await run(() => supabase.from('students').insert(rows), `تم تسجيل ${rows.length} طالب. انسخ أكواد الأولياء من القائمة.`);
    };
    $('#add-student').onclick = () => addStudents([$('#student-name').value]);
    $('#add-bulk').onclick = () => addStudents($('#bulk-names').value.split('\n'));
    $('#search').oninput = (e) => { $('#student-list').innerHTML = studentList(e.target.value.trim()); bindStudentButtons(); };
    bindStudentButtons();
  }
  if (tab === 'attendance') $('#save-att').onclick = () => {
    const rows = [...document.querySelectorAll('[data-att]')].map(sel => ({ student_id: sel.dataset.att, day: $('#att-day').value, status: sel.value }));
    run(() => supabase.from('attendance').upsert(rows, { onConflict: 'student_id,day' }), 'تم حفظ الحضور');
  };
  if (tab === 'memorization') $('#save-mem').onclick = () => run(() => supabase.from('memorization').insert({
    student_id: $('#mem-student').value, surah: $('#mem-surah').value.replace(/^\d+\.\s*/, ''),
    ayah_from: +$('#mem-from').value, ayah_to: +$('#mem-to').value, grade: $('#mem-grade').value, note: $('#mem-note').value.trim()
  }), 'تم تسجيل الحفظ');
  if (tab === 'points') $('#save-point').onclick = () => run(() => supabase.from('points').insert({
    student_id: $('#point-student').value, amount: +$('#point-amount').value, reason: $('#point-reason').value.trim()
  }), 'تم حفظ النقاط');
  if (tab === 'messages') document.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => {
    const body = document.querySelector(`#reply-${CSS.escape(b.dataset.reply)}`).value.trim();
    if (body) run(() => supabase.from('messages').insert({ owner_id: session.user.id, student_id: b.dataset.reply, sender: 'teacher', body, read_by_teacher: true }), 'تم إرسال الرد');
  });
  if (tab === 'settings') {
    $('#save-settings').onclick = () => run(() => supabase.from('school_settings').upsert({
      owner_id: session.user.id, school_name: $('#set-school').value.trim() || 'مدرسة التعليم القرآني',
      teacher_name: $('#set-teacher').value.trim(), weekly_goal_ayahs: +$('#set-goal').value || 20, updated_at: new Date().toISOString()
    }), 'تم حفظ الإعدادات');
    $('#export').onclick = () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'quran-school-backup.json'; a.click(); URL.revokeObjectURL(a.href);
    };
    $('#logout').onclick = async () => { await supabase.auth.signOut(); session = null; landing(); };
  }
}
function bindStudentButtons() {
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'تم النسخ'; });
  document.querySelectorAll('[data-new-code]').forEach(b => b.onclick = () => confirm('تجديد الكود؟ الكود القديم يتوقف فورًا') &&
    run(() => supabase.from('students').update({ parent_code: makeCode() }).eq('id', b.dataset.newCode), 'تم تجديد كود الولي'));
  document.querySelectorAll('[data-move]').forEach(sel => sel.onchange = () =>
    run(() => supabase.from('students').update({ group_id: sel.value || null }).eq('id', sel.dataset.move), 'تم نقل الطالب'));
  document.querySelectorAll('[data-del-student]').forEach(b => b.onclick = () => confirm('حذف الطالب وكل بياناته نهائيًا؟') &&
    run(() => supabase.from('students').delete().eq('id', b.dataset.delStudent), 'تم حذف الطالب'));
}

async function start() {
  if (!configured) return needConfig();
  const { data: auth } = await supabase.auth.getSession();
  session = auth.session;
  if (session) return loadTeacher();
  landing();
}
start();
