/* 考研择校（多专业） - 渲染进程逻辑 */
'use strict';

const PROVS = ["北京","天津","河北","山西","内蒙古","辽宁","吉林","黑龙江","上海","江苏","浙江","安徽","福建","江西","山东","河南","湖北","湖南","广东","广西","海南","重庆","四川","贵州","云南","西藏","陕西","甘肃","青海","宁夏","新疆"];
// 年份降序：第一项是"当前招生年度"。每年 9-10 月新简章发布后，在这里加一个新年份、删掉最老的即可。
const YEARS = [2027, 2026, 2025, 2024];
const ALL_TAGS = ["985", "211", "双一流", "财经类", "自划线"];
// 没有 Electron 桥 = 跑在浏览器里（网页版）。数据改在浏览器 localStorage，只对自己生效。
const WEB_MODE = !window.api;

/* ---------- 主题：跟随系统 / 浅色 / 深色 ----------
 * CSS 侧用 :root[data-theme="dark"] 取变量，JS 负责把「跟随系统」解析成具体值写到
 * <html data-theme> 上——这样手动选择可以覆盖系统偏好。 */
const THEME_KEY = 'kaoyan-theme';
function themePref() {
  try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; }
}
function applyTheme() {
  const pref = themePref();
  const dark = pref === 'dark' ||
    (pref === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (typeof renderThemeSeg === 'function') renderThemeSeg();
}
function setTheme(pref) {
  try { localStorage.setItem(THEME_KEY, pref); } catch (e) {}
  applyTheme();
  try { if (window.parent !== window) window.parent.postMessage({ type: 'hub-theme-changed', theme: pref }, location.origin); } catch (e) {}
}
window.HubTheme = { get: themePref, set: setTheme };
function renderThemeSeg() {
  const pref = themePref();
  document.querySelectorAll('#themeSeg [data-t]').forEach(b =>
    b.classList.toggle('on', b.dataset.t === pref));
}
applyTheme();
if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) mq.addEventListener('change', () => { if (themePref() === 'auto') applyTheme(); });
}

let DATA = null;               // {national, schools}
let FAV = new Set(JSON.parse(localStorage.getItem('fav') || '[]'));
let CMP = [];                  // 待对比院校 id
let VIEW = 'query';
let PAPERS_INDEX = null;
let SCORE = null;              // 分数匹配：用户输入的预估总分

/* ---------- 多专业大类（方案A）：每个大类独立数据目录，金融保持默认 ---------- */
const DATA_VERSION = 9;
const MAJORS = {
  fin:  { label: '金融',           z: '金融专硕',           x: '金融学硕',         zCode: '0251',   xCode: '0202', cat: '经济学', dir: '',     math: [['396', '考396经综'], ['数学三', '考数学三']] },
  cs:   { label: '计算机/电子信息', z: '计算机专硕',         x: '计算机学硕',       zCode: '0854',   xCode: '0812', cat: '工学',   dir: 'cs/',  math: [['数学一', '考数一'], ['数学二', '考数二'], ['408', '考408']] },
  law:  { label: '法律(非法学)',    z: '法律专硕(非法学)',   x: '',                 zCode: '035101', xCode: '',     cat: '法学',   dir: 'law/', math: [] },
  stat: { label: '应用统计',        z: '应用统计专硕',       x: '统计学硕',         zCode: '0252',   xCode: '0714', cat: '经济学', dir: 'stat/',math: [['数学三', '考数三']] },
  mib:  { label: '国际商务',        z: '国际商务专硕',       x: '国际贸易学硕',     zCode: '0254',   xCode: '0202', cat: '经济学', dir: 'mib/', math: [['数学三', '考数三'], ['396', '考396']] },
  mpacc:{ label: '会计MPAcc',       z: '会计专硕',           x: '会计学硕',         zCode: '1253',   xCode: '1202', cat: '管理学', dir: 'mpacc/',math: [] },
  edu:  { label: '教育',            z: '教育专硕',           x: '教育学硕',         zCode: '0451',   xCode: '0401', cat: '教育学', dir: 'edu/', math: [] },
  jmc:  { label: '新闻与传播',      z: '新传专硕',           x: '新闻传播学硕',     zCode: '0552',   xCode: '0503', cat: '文学',   dir: 'jmc/', math: [] },
  phil: { label: '哲学', z: '应用伦理专硕', x: '哲学学硕', zCode: '0151', xCode: '0101', cat: '哲学', dir: 'phil/', math: [] },
  hist: { label: '历史学', z: '博物馆专硕', x: '历史学学硕', zCode: '0651', xCode: '0602', cat: '历史学', dir: 'hist/', math: [] },
  sci:  { label: '理学(数理化生)', z: '', x: '理学学硕(数/物/化/生)', zCode: '', xCode: '0701/0702/0703/0710', cat: '理学', dir: 'sci/', math: [] },
  agr:  { label: '农学', z: '农学专硕', x: '农学学硕', zCode: '0951', xCode: '0901', cat: '农学', dir: 'agr/', math: [] },
  med:  { label: '临床医学', z: '临床医学专硕', x: '临床医学学硕', zCode: '1051', xCode: '1002', cat: '医学', dir: 'med/', math: [] },
  nur:  { label: '护理', z: '护理专硕', x: '护理学硕', zCode: '1054', xCode: '1011', cat: '医学', dir: 'nur/', math: [] },
  pharm:{ label: '药学', z: '药学专硕', x: '药学学硕', zCode: '1055', xCode: '1007', cat: '医学', dir: 'pharm/', math: [] },
  art:  { label: '艺术(音乐/美术/设计)', z: '艺术专硕', x: '艺术学硕', zCode: '1352~1357', xCode: '1301', cat: '艺术学', dir: 'art/', math: [] },
  mba:  { label: '工商管理MBA', z: 'MBA专硕', x: '', zCode: '1251', xCode: '', cat: '管理学', dir: 'mba/', math: [] },
  mpa:  { label: '公共管理MPA', z: 'MPA专硕', x: '', zCode: '1252', xCode: '', cat: '管理学', dir: 'mpa/', math: [] },
  mem:  { label: '工程管理MEM', z: 'MEM专硕', x: '', zCode: '1256', xCode: '', cat: '管理学', dir: 'mem/', math: [] },
  mlis: { label: '图书情报', z: '图书情报专硕', x: '', zCode: '1255', xCode: '', cat: '管理学', dir: 'mlis/', math: [] },
  tax:  { label: '税务', z: '税务专硕', x: '税务学硕', zCode: '0253', xCode: '0202', cat: '经济学', dir: 'tax/', math: [['数学三', '考数三'], ['396', '考396']] },
  ins:  { label: '保险', z: '保险专硕', x: '保险学硕', zCode: '0255', xCode: '0202', cat: '经济学', dir: 'ins/', math: [['数学三', '考数三'], ['396', '考396']] },
  mv:   { label: '资产评估', z: '资产评估专硕', x: '资产评估学硕', zCode: '0256', xCode: '0202', cat: '经济学', dir: 'mv/', math: [['数学三', '考数三'], ['396', '考396']] },
  ee:   { label: '电气工程', z: '电气专硕', x: '电气学硕', zCode: '085801', xCode: '0808', cat: '工学', dir: 'ee/', math: [['数学一', '考数一']] },
  me:   { label: '机械', z: '机械专硕', x: '机械学硕', zCode: '0855', xCode: '0802', cat: '工学', dir: 'me/', math: [['数学一', '考数一']] },
  ce:   { label: '土木水利', z: '土木水利专硕', x: '土木学硕', zCode: '0859', xCode: '0814', cat: '工学', dir: 'ce/', math: [['数学一', '考数一']] },
  se:   { label: '软件工程', z: '软件专硕', x: '软件学硕', zCode: '085405', xCode: '0835', cat: '工学', dir: 'se/', math: [['数学一', '考数一'], ['408', '考408']] },
  mti:  { label: '翻译硕士', z: '翻译专硕', x: '翻译学硕', zCode: '0551', xCode: '0502', cat: '文学', dir: 'mti/', math: [] },
  cll:  { label: '中国语言文学', z: '', x: '中国语言文学学硕', zCode: '', xCode: '0501', cat: '文学', dir: 'cll/', math: [] },
  psy:  { label: '应用心理', z: '应用心理专硕', x: '心理学学硕', zCode: '0454', xCode: '0402', cat: '教育学', dir: 'psy/', math: [] },
  soc:  { label: '社会学/政治学/马克思', z: '社会工作专硕', x: '社会学/政治学/马克思学硕', zCode: '0352', xCode: '0303/0302/0305', cat: '法学', dir: 'soc/', math: [] }
};
let CUR_MAJOR = 'fin';
const majorCfg = () => MAJORS[CUR_MAJOR] || MAJORS.fin;
const progName = key => key === 'z' ? (majorCfg().z || majorCfg().label + '专硕') : (majorCfg().x || majorCfg().label + '学硕');
const progCodeName = key => { const c = key === 'z' ? majorCfg().zCode : majorCfg().xCode; return progName(key) + (c ? `（${c}）` : ''); };
const noFinText = () => `未查到${majorCfg().label}硕士招生`;
function rebuildMajorUI() {
  const fp = $('#fProgram'); const cur = fp.value;
  /* 只列出该大类真实存在的学位侧：理学/中文等只有学硕，默认就落到学硕，
   * 否则默认停在空的「专硕」上，几百所院校一所都看不见 */
  const hasZ = !!majorCfg().z, hasX = !!majorCfg().x;
  fp.innerHTML = (hasZ ? `<option value="z">${progName('z')}</option>` : '') + (hasX ? `<option value="x">${progName('x')}</option>` : '') + `<option value="">两者都看</option>`;
  const fallback = hasZ ? 'z' : (hasX ? 'x' : '');
  fp.value = [...fp.options].some(o => o.value === cur) ? cur : fallback;
  const fs2 = $('#fMath'); const mv = fs2.value;
  fs2.innerHTML = '<option value="">初试科目不限</option>' + majorCfg().math.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  fs2.value = [...fs2.options].some(o => o.value === mv) ? mv : '';
}
const matchMath = (m, val) => val === '396' ? m.includes('396')
  : val === '数学三' ? (m.includes('303') || m.includes('数学三') || m.includes('数三'))
  : m.includes(val);

/* ---------- 兼容浏览器调试（无 Electron 环境时用 fetch + localStorage 模拟） ---------- */
function getApi() {
  if (window.api) return window.api;
  const KEY = 'mock-kaoyan-data::' + CUR_MAJOR;
  const seed = async () => {
    if (window.__KAOYAN_DATA__ && CUR_MAJOR === 'fin') return JSON.parse(JSON.stringify(window.__KAOYAN_DATA__));
    const dir = majorCfg().dir;
    const n = await (await fetch(`../data/${dir}national.json`)).json();
    let schools;
    if (!dir) {
      const parts = await Promise.all([1, 2, 3, 4].map(i => fetch(`../data/batch${i}.json`).then(r => r.json())));
      schools = [].concat(...parts);
    } else {
      schools = await (await fetch(`../data/${dir}schools.json`)).json();
    }
    return { version: DATA_VERSION, national: n, schools };
  };
  return {
    loadData: async () => {
      const s = localStorage.getItem(KEY);
      if (s) { const d = JSON.parse(s); if (d.version === DATA_VERSION) return d; }
      const d = await seed();
      localStorage.setItem(KEY, JSON.stringify(d));
      return d;
    },
    saveData: async d => { localStorage.setItem(KEY, JSON.stringify(d)); return true; },
    resetData: async () => { localStorage.removeItem(KEY); return seed(); },
    exportData: async d => {
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'kaoyan-data-backup.json'; a.click();
      return 'downloaded';
    },
    importData: async () => { alert('导入功能需在桌面应用中使用'); return null; },
    openDataDir: async () => {}
  };
}

/* ---------- 工具 ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId = id => DATA.schools.find(x => x.id === id);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(t._h);
  t._h = setTimeout(() => t.style.display = 'none', 2200);
}

function saveFav() { localStorage.setItem('fav', JSON.stringify([...FAV])); }

// 从字符串解析“万元”数值（保留原始口径，取第一个数字）
function parseFeeWan(str) {
  if (!str || /待核实|—/.test(str)) return Infinity;
  const m = str.replace(/,/g, '').match(/([\d.]+)/);
  if (!m) return Infinity;
  let n = parseFloat(m[1]);
  if (/万/.test(str.slice(m.index))) return n;
  return n >= 1000 ? n / 10000 : n; // 8000元 → 0.8万
}
function parseYears(d) {
  const m = String(d || '').match(/([\d.]+)/);
  return m ? parseFloat(m[1]) : null;
}
function feeYears(p) { return parseYears((p || {}).d) || 2; }   // 学制缺失按 2 年（专硕主流）估

/**
 * 折算成「全程总额（万元）」再排序。
 * 学费口径有「8000元/年」和「13万/全程」两种，直接比数字会失真
 * （成都理工 7200元/年 会排到 13万/全程 前面）。
 *
 * 三种写法都要处理对：
 *   「10000元/年（全程25000元）」→ 全程有数字，取 2.5 万（不能取到前面的 1 万）
 *   「约15-17万/全程（需核实）」→ 全程在数字后面，取 15 万
 *   「8000元/年」              → 按年，× 学制
 */
/**
 * 学费口径混杂（「8000元/年」与「13万/全程」），还有「光华18.8万 / 经院10万」这种
 * 一个字段塞多个数字的写法；更坑的是「（2026年）」这种年份会被当成数字抓出来
 * （2026/10000 ≈ 0.2 万，曾让贸大在报告里显示学费 0.2 万）。
 * 统一拆成区间：按年计价的 × 学制；全程计价的直接取；多个数字取最小值用于排序。
 */
function feeRange(p) {
  const s = String((p || {}).f || '').replace(/,/g, '');
  if (!s || /待核实/.test(s)) return null;
  const isTotal = /全程|总额|合计/.test(s);
  let nums = [...s.matchAll(/([\d.]+)\s*(万|元)/g)].map(m => {
    const n = parseFloat(m[1]);
    return m[2] === '万' ? n : n / 10000;
  }).filter(n => n > 0 && n < 80);
  if (!nums.length) return null;
  if (!isTotal) nums = nums.slice(0, 1).map(n => n * feeYears(p));
  const uniq = [...new Set(nums.map(n => Math.round(n * 10) / 10))].sort((a, b) => a - b);
  return { min: uniq[0], max: uniq[uniq.length - 1], multi: uniq.length > 1 };
}
function feeTotalWan(p) {
  const r = feeRange(p);
  return r ? r.min : Infinity;
}
function feeIsPerYear(p) {
  const f = String((p || {}).f || '');
  return isFinite(parseFeeWan(f)) && !/全程|总额|合计/.test(f);
}
/**
 * 取一所院校「用于排序和分数匹配」的复试线数值。
 *
 * ⚠️ 两个坑（都踩过）：
 * 1) 有多年数据时不能用 Math.max——那会让「卡片显示 2026 年的 324、排序却按 2025 年的 333」
 *    （中国海洋大学学硕就是这样）。要跟 lineCell 一致，取**最新年份**。
 * 2) 约数里常带年份，如「国家线（2026年A类324）」——直接 match(/(\d{3})/) 会取到年份里的
 *    「202」，实测 6 条记录因此被当成 202 分沉到排序末尾。必须先剥掉年份再取数。
 */
function parseLineVal(p) {
  if (p.l) {
    const y = YEARS.find(y => p.l[y] > 0);      // YEARS 是降序，第一个命中的就是最新年份
    if (y) return p.l[y];
  }
  if (p.la) {
    const s = String(p.la);
    const cleaned = s.replace(/(19|20)\d{2}/g, ' ');   // 先剥掉年份
    const nums = [...cleaned.matchAll(/\d+/g)].map(m => parseInt(m[0], 10));
    const hit = nums.find(v => v >= 200 && v <= 500);  // 分数线合理区间
    if (hit) return hit;
    if (nums.length) return nums[0];
  }
  return null;
}
/**
 * 从「录取人数 / 报名人数」文本里取数字。
 *
 * ⚠️ 不能直接取第一个数字。这些字段是自由文本，实测 81 条里 80 条的首个数字是**年份**，
 * 例如「2026年统考招生计划36人」→ 会解析成 2026。后果：
 *   ·「录取人数 多→少」排序实际按年份排（等于没排）
 *   · 报录比用错数字算出来是假的
 * 还有「020204金融学…计划招生25人」这种，首个数字是专业代码。
 *
 * 策略：只认「数字 + 人/名」这种计人单位（天然排除年份、专业代码、分数），
 * 排除「推免/保研」前面的数（那不算统考录取），再按 录取 > 招生/计划 > 任意 的优先级取。
 */
function parseCount(str) {
  if (!str) return null;
  const s = String(str);
  const cands = [...s.matchAll(/(\d+(?:\.\d+)?)\s*[人名]/g)]
    .map(m => ({
      v: parseFloat(m[1]),
      // 判定「是不是推免数」只看紧邻的 5 个字，否则会把
      // 「推免5人、录取14人」里的 14 也误杀（窗口太宽会连前面的推免一起圈进来）
      near: s.slice(Math.max(0, m.index - 5), m.index),
      before: s.slice(Math.max(0, m.index - 10), m.index)
    }))
    .filter(c => !/推免|保研/.test(c.near));
  if (!cands.length) return null;
  const pick = kws => cands.find(c => kws.some(k => c.before.includes(k)));
  const hit = pick(['录取']) || pick(['招生', '拟招', '计划', '指标']) || cands[0];
  return hit.v;
}
function ratioText(p) {
  const e = parseCount(p.e), a = parseCount(p.a);
  if (e && a && a > 0) return (a / e).toFixed(1) + ' : 1';
  return '—';
}
// 官方逐校核验字段（2026 复试线原文 / 拟招 / 报录比）：卡片上只放短口径，全文进详情
function planFull(p) { return (p && p.plan) || ''; }
function planShort(p) {
  const s = planFull(p);
  if (!s || /^待核实/.test(s)) return '';
  const m = s.match(/(\d[\d,]*)\s*人/);
  return m ? m[1] + ' 人' : '';
}
function ratioVal(p) {
  const s = String((p && p.ratio) || '');
  if (!s) return null;
  let m = s.match(/报录比\s*([\d.]+)/);
  if (m) return parseFloat(m[1]);
  m = s.match(/([\d,]+)\s*报考\s*\/\s*([\d,]+)\s*录取/);
  if (!m) m = s.match(/(?:报考|报名)\s*([\d,]+)\s*人?[^；;]{0,24}?录取\s*([\d,]+)/);
  if (m) {
    const a = parseFloat(m[1].replace(/,/g, '')), e = parseFloat(m[2].replace(/,/g, ''));
    if (a > 0 && e > 0) return a / e;
  }
  return null;
}
function ratioShort(p) {
  const v = ratioVal(p);
  return v ? v.toFixed(1) + ' : 1' : '';
}
// 取 URL 的域名，用于把「来源 1」换成用户能看懂的出处
function hostOf(u) {
  try { return new URL(u).host.replace(/^www\./, ''); } catch (e) { return String(u).slice(0, 30); }
}
// 一所院校填了几个有效字段（用于「资料完整度」筛选）
function filledCount(s) {
  let n = 0;
  for (const k of ['z', 'x']) {
    const p = s[k]; if (!p) continue;
    for (const f of ['m', 'j', 'f', 'd', 'e', 'a', 'bk', 'emp', 'plan']) {
      if (p[f] && !/^待核实/.test(String(p[f]))) n++;
    }
    if (p.l && Object.keys(p.l).length) n++;
  }
  return n;
}
// 分数匹配：把预估总分和院校复试线比，给出冲/稳/保
function matchOf(line, score) {
  if (line == null) return null;
  const d = score - line;
  if (d >= 15) return { key: 'bao', label: '保底', cls: 'match-bao', diff: d };
  if (d >= 0) return { key: 'wen', label: '稳妥', cls: 'match-wen', diff: d };
  if (d >= -15) return { key: 'chong', label: '冲刺', cls: 'match-chong', diff: d };
  return { key: 'none', label: '差距大', cls: 'match-none', diff: d };
}
function downloadFile(name, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
function toCsv(rows) {
  return '\uFEFF' + rows.map(r => r.map(c => {
    const v = String(c == null ? '' : c).replace(/"/g, '""');
    return /[",\n]/.test(v) ? `"${v}"` : v;
  }).join(',')).join('\r\n');   // \uFEFF 是 BOM，否则 Excel 打开中文会乱码
}

/* ---------- 卡片/列表渲染 ---------- */
function lineCell(p) {
  if (p.l) {
    const y = YEARS.find(y => p.l[y] > 0);
    if (y) return `<b>${p.l[y]}</b><small style="color:var(--muted)">（${y}复试线）</small>`;
  }
  if (p.la) return `<span class="warn">≈ ${esc(p.la)}</span><small style="color:var(--muted)">（网络资料）</small>`;
  return '<span class="muted">待核实</span>';
}
function progRow(sch, key) {
  const p = sch[key] || {};
  const name = progName(key);
  const math = p.m ? esc(p.m) : '<span class="muted">待核实</span>';
  // 报录比需要「录取人数」和「报名人数」同时有值才算得出来，绝大多数院校不公布报名人数，
  // 所以这一格通常是「—」。不再重复显示"报名—"这类无信息量的字。
  // 新增的官方逐校核验数据（plan/ratio）优先；卡片只放「拟招人数」与折算比值，全文进详情。
  const pl = planShort(p), pf = planFull(p);
  const enroll = pl || (p.e ? esc(p.e) : '<span class="muted">—</span>');
  const ratio = ratioShort(p) || (ratioText(p) === '—' ? '' : ratioText(p));
  const enrollLabel = pl ? '拟招' : (p.e ? '录取' : '拟招');
  return `<div class="program">
    <div class="p-name">${name}</div>
    <div class="cell"><b>复试线</b><span>${lineCell(p)}</span></div>
    <div class="cell"><b>${enrollLabel} / 报录比</b><span${pf ? ` title="${esc(pf)}"` : ''}>${enroll}${ratio ? ' · ' + ratio : ''}</span></div>
    <div class="cell"><b>学费 / 学制</b><span>${p.f ? esc(p.f) : '<span class="muted">待核实</span>'} · ${p.d ? esc(p.d) : '—'}</span></div>
    <div class="cell"><b>初试科目</b><span>${math}${p.j ? ' + ' + esc(p.j) : ''}</span></div>
  </div>`;
}
function tagHtml(tags) {
  return (tags || []).map(t => `<span class="tag" data-t="${esc(t)}">${esc(t)}</span>`).join('');
}

function filteredSchools() {
  const kw = $('#fSearch').value.trim().toLowerCase();
  const prov = $('#fProv').value;
  const tag = $('#fTag').value;
  const math = $('#fMath').value;
  const sort = $('#fSort').value;
  const onlyFav = $('#fFav').checked;
  const complete = $('#fComplete') ? $('#fComplete').value : '';
  const onlyFit = $('#fFit') ? $('#fFit').checked : false;
  const progKey = $('#fProgram').value;   // '' = 两者都看（不能 || 'z'，否则该选项永远等于专硕）
  const score = SCORE;
  // 两侧都看时，筛选/排序按「任一侧满足」与「优先专硕侧」处理
  const sides = s => progKey ? [s[progKey] || {}] : [s.z, s.x].filter(Boolean);
  const P = s => (progKey ? s[progKey] : (s.z || s.x)) || {};

  let list = DATA.schools.filter(s => {
    /* 选定专硕/学硕侧时，只显示该侧真有数据的院校。
     * 官方专业库按专业分别维护，同一所学校常常只有一侧在库；
     * 不过滤就会列出一堆「待核实」空卡，且计数虚高。看全部用「两者都看」。 */
    if (progKey) {
      const p = s[progKey];
      if (!p || !(p.m || p.j || p.l || p.f || p.e || p.nt)) return false;
    }
    if (prov && s.prov !== prov) return false;
    if (tag && !(s.tags || []).includes(tag)) return false;
    if (onlyFav && !FAV.has(s.id)) return false;
    if (kw && !(s.name.toLowerCase().includes(kw) || (s.city || '').toLowerCase().includes(kw))) return false;
    if (math) {
      if (!sides(s).some(p => matchMath(p.m || '', math))) return false;
    }
    if (complete) {
      const ok = p => (complete === 'line' ? !!(p.l && Object.keys(p.l).length)
        : complete === 'fee' ? !!(p.f && !/待核实/.test(p.f))
        : complete === 'enroll' ? !!p.e
        : filledCount(s) >= 5);
      if (!sides(s).some(ok)) return false;
    }
    if (onlyFit && score != null) {
      const diffs = sides(s).map(p => matchOf(parseLineVal(p), score)).filter(Boolean).map(m => m.diff);
      if (!diffs.length || Math.max(...diffs) < 0) return false;
    }
    return true;
  });

  const w = s => (s.tags || []).includes('985') ? 0 : (s.tags || []).includes('211') ? 1 : (s.tags || []).includes('双一流') ? 2 : 3;
  const cmpDefault = (a, b) => (PROVS.indexOf(a.prov) - PROVS.indexOf(b.prov)) || (w(a) - w(b)) || a.name.localeCompare(b.name, 'zh');
  const cmps = {
    default: cmpDefault,
    line: (a, b) => (parseLineVal(P(b)) ?? -1) - (parseLineVal(P(a)) ?? -1),
    // 学费：先按口径折算成全程总额再比，避免「元/年」和「万/全程」直接比大小
    fee: (a, b) => feeTotalWan(P(a)) - feeTotalWan(P(b)),
    enroll: (a, b) => (parseCount(P(b).e) ?? -1) - (parseCount(P(a).e) ?? -1),
    complete: (a, b) => filledCount(b) - filledCount(a) || cmpDefault(a, b),
    diff: (a, b) => {
      if (score == null) return cmpDefault(a, b);
      const ma = matchOf(parseLineVal(P(a)), score);
      const mb = matchOf(parseLineVal(P(b)), score);
      const da = ma ? ma.diff : -9999, db = mb ? mb.diff : -9999;
      return db - da || cmpDefault(a, b);
    },
    fav: (a, b) => (FAV.has(b.id) ? 1 : 0) - (FAV.has(a.id) ? 1 : 0) || cmpDefault(a, b)
  };
  return list.sort(cmps[sort] || cmpDefault);
}

/* 一张院校卡（查询页与收藏页共用同一份标记，避免两处样式走偏） */
function schoolCardHtml(s, pk, progs) {
  const m = SCORE != null ? matchOf(parseLineVal(s[pk] || {}), SCORE) : null;
  const tags = s.tags || [];
  const tier = tags.includes('985') ? 'tier-985' : tags.includes('211') ? 'tier-211' : tags.includes('财经类') ? 'tier-caijing' : '';
  return `<div class="school ${tier} ${s.noFinance ? 'nofin' : ''}" data-id="${s.id}">
    <div class="school-head" onclick="openDetail('${s.id}')">
      <span class="school-name">${esc(s.name)}</span>${tagHtml(s.tags)}
      ${s.noFinance ? `<span class="badge-nofin">${noFinText()}</span>` : ''}
      <span class="school-city">${esc(s.city || s.prov)}</span>
      ${m ? `<span class="match-badge ${m.cls}" title="预估分与复试线相差 ${m.diff > 0 ? '+' : ''}${m.diff} 分">${m.label} ${m.diff > 0 ? '+' : ''}${m.diff}</span>` : ''}
      <button style="margin-left:auto" onclick="toggleCmp('${s.id}')">${CMP.includes(s.id) ? '✓ 已选对比' : '± 对比'}</button>
      <button class="star ${FAV.has(s.id) ? 'on' : ''}" onclick="toggleFav(event,'${s.id}')" title="收藏">★</button>
    </div>
    ${progs.map(k => progRow(s, k)).join('')}
  </div>`;
}

/* ---------- 我的收藏 ---------- */
function renderFav() {
  const progSel = $('#fProgram').value;
  const pk = progSel || 'z';
  const list = DATA.schools.filter(s => FAV.has(s.id))
    .sort((a, b) => (parseLineVal(b[pk] || {}) ?? -1) - (parseLineVal(a[pk] || {}) ?? -1));
  $('#favCount').textContent = `共 ${list.length} 所`;
  if (!list.length) {
    $('#favResults').innerHTML = '<div class="empty-tip">还没有收藏。<br>在「院校查询」里点院校右侧的 ★ 加入收藏，收藏会保存在本机。</div>';
    return;
  }
  $('#favResults').innerHTML = list.map(s => {
    const progs = progSel ? [progSel] : (s.z ? ['z'] : []).concat(s.x ? ['x'] : []);
    return schoolCardHtml(s, pk, progs);
  }).join('');
}
function exportFavCsv() {
  const list = DATA.schools.filter(s => FAV.has(s.id));
  if (!list.length) { toast('收藏夹是空的'); return; }
  const rows = [['院校', '省份', '城市', '层次', '专硕复试线', '学硕复试线', '学费', '备注']];
  list.forEach(s => rows.push([
    s.name, s.prov, s.city || '', (s.tags || []).join('/'),
    (s.z && s.z.l) ? Object.entries(s.z.l).sort((a, b) => b[0] - a[0])[0].join('年：') : '',
    (s.x && s.x.l) ? Object.entries(s.x.l).sort((a, b) => b[0] - a[0])[0].join('年：') : '',
    (s.z || s.x || {}).f || '', s.note || ''
  ]));
  downloadFile(`${majorCfg().label}考研择校-我的收藏.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  toast(`已导出 ${list.length} 所收藏`);
}

function renderResults() {
  const progSel = $('#fProgram').value;
  const list = filteredSchools();
  if (!list.length) {
    $('#results').innerHTML = '<div class="empty-tip">没有符合条件的院校，试试放宽筛选条件～</div>';
    return;
  }
  const groups = new Map();
  for (const s of list) { if (!groups.has(s.prov)) groups.set(s.prov, []); groups.get(s.prov).push(s); }

  let html = `<div class="muted" style="margin-bottom:8px;font-size:12px">共 ${list.length} 所${SCORE != null ? `（按预估 ${SCORE} 分匹配）` : ''}</div>`;
  for (const [prov, schools] of groups) {
    html += `<div class="prov-head">${esc(prov)} <small>（${schools.length} 所）</small></div>`;
    for (const s of schools) {
      const progs = progSel ? [progSel] : (s.z ? ['z'] : []).concat(s.x ? ['x'] : []);
      html += schoolCardHtml(s, progSel || 'z', progs);
    }
  }
  $('#results').innerHTML = html;
}

// 导出当前筛选 + 当前排序的结果为 CSV，可直接用 Excel 打开
function exportCurrentCsv() {
  const progSel = $('#fProgram').value;   // '' = 两者都看：每侧各出一行，别静默只导专硕
  const list = filteredSchools();
  if (!list.length) { toast('当前没有可导出的院校'); return; }
  const rows = [[
    '省份', '城市', '院校', '层次', '数据年份', '学位类型',
    '复试线', '复试线年份', '录取人数', '报录比', '学费', '学制',
    '初试数学', '专业课', '参考书目', '就业口碑', '备注', '核实来源',
    '拟招人数（官方）', '2026复试线（官方原文）', '报录比（官方）', '校方出处', '核验快照'
  ]];
  let n = 0;
  for (const s of list) {
    const keys = progSel ? [progSel] : ['z', 'x'].filter(k => s[k]);
    for (const k of keys) {
      const p = s[k] || {};
      const y = p.l && YEARS.find(y => p.l[y] > 0);
      const r = ratioText(p);
      rows.push([
        s.prov, s.city || '', s.name, (s.tags || []).join('/'), s.y || '', progName(k),
        y ? p.l[y] : (p.la ? '≈' + p.la : ''), y || '',
        p.e || '', r === '—' ? '' : r,
        p.f || '', p.d || '', p.m || '', p.j || '', p.bk || '', p.emp || '', p.nt || '',
        (s.sources || []).join(' '),
        p.plan || '', p.line26 || '', p.ratio || '', (p.srcs || []).join(' '), p.snap || ''
      ]);
      n++;
    }
  }
  const pn = progSel ? progName(progSel) : '专硕+学硕';
  downloadFile(`${majorCfg().label}考研择校-${pn}-${list.length}所.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  toast(`已导出 ${list.length} 所院校（${n} 条学位记录）`);
}

function toggleFav(ev, id) {
  ev.stopPropagation();
  FAV.has(id) ? FAV.delete(id) : FAV.add(id);
  saveFav();
  if (VIEW === 'query') renderResults();
  if (VIEW === 'fav') renderFav();
}

/* ---------- 筛选链接：把当前筛选写进 URL，可分享给同学 ---------- */
const KY_URL_DEFAULTS = { prov: '', tag: '', program: 'z', math: '', sort: 'default', complete: '', fav: false, fit: false, score: '', q: '' };
function kyFiltersToQuery() {
  const cur = {
    prov: $('#fProv').value, tag: $('#fTag').value, program: $('#fProgram').value,
    math: $('#fMath').value, sort: $('#fSort').value,
    complete: $('#fComplete') ? $('#fComplete').value : '',
    fav: $('#fFav').checked, fit: $('#fFit') ? $('#fFit').checked : false,
    score: $('#fScore') ? $('#fScore').value : '', q: $('#fSearch').value.trim()
  };
  const parts = [];
  if (CUR_MAJOR && CUR_MAJOR !== 'fin') parts.push('major=' + encodeURIComponent(CUR_MAJOR));
  for (const k of Object.keys(KY_URL_DEFAULTS)) {
    const v = cur[k], d = KY_URL_DEFAULTS[k];
    if (typeof d === 'boolean') { if (v) parts.push(k + '=1'); }
    else if (v !== d && v !== '' && v != null) parts.push(k + '=' + encodeURIComponent(v));
  }
  return parts.join('&');
}
function kyShareUrl() {
  const q = kyFiltersToQuery();
  let base;
  try { base = (window.parent !== window ? window.parent.location.href : location.href).split('#')[0]; }
  catch (e) { base = location.href.split('#')[0]; }
  return base + '#/kaoyan' + (q ? '?' + q : '');
}
function kyCopyFilterLink() {
  const url = kyShareUrl();
  const done = () => toast('已复制筛选链接，可直接发给同学');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(() => kyCopyFallback(url, done));
  } else kyCopyFallback(url, done);
}
function kyCopyFallback(url, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta); done();
  } catch (e) { window.prompt('复制下方链接：', url); }
}
/* 把 URL 里的筛选值落到控件上（只设存在的选项，避免脏值）；在数据就绪后调用 */
function applyKyUrlFilters(qs) {
  const setSel = (id, val) => {
    const el = $(id); if (!el || val == null) return;
    if (Array.prototype.some.call(el.options, o => o.value === val)) { el.value = val; }
  };
  setSel('#fProv', qs.get('prov'));
  setSel('#fTag', qs.get('tag'));
  setSel('#fProgram', qs.get('program'));
  setSel('#fMath', qs.get('math'));
  setSel('#fSort', qs.get('sort'));
  setSel('#fComplete', qs.get('complete'));
  if (qs.get('fav')) $('#fFav').checked = true;
  if (qs.get('fit') && $('#fFit')) $('#fFit').checked = true;
  if (qs.get('score') && $('#fScore')) {
    $('#fScore').value = qs.get('score');
    const v = parseFloat(qs.get('score')); SCORE = isFinite(v) && v > 0 ? v : null;
  }
  if (qs.get('q')) $('#fSearch').value = qs.get('q');
  document.querySelectorAll('.filters select').forEach(sel => sel.classList.toggle('nondefault', !!sel.value));
}

/* 前程指北：档案预填与搜索定位 */
(function () {
  function ready(cb) {
    if (DATA && DATA.schools && DATA.schools.length) return cb();
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (DATA && DATA.schools && DATA.schools.length) { clearInterval(t); cb(); }
      else if (n > 60) clearInterval(t);
    }, 250);
  }
  ready(function () {
    try {
      var p = JSON.parse(localStorage.getItem('hub_profile_v1') || 'null');
      if (p) {
        if (p.score) $('#fScore').value = p.score;
        if (p.region) {
          var sel = $('#fProv');
          if (sel && Array.prototype.some.call(sel.options, function (o) { return o.value === p.region; })) sel.value = p.region;
        }
        if (p.math) $('#fMath').value = p.math;
      }
      var qs = new URLSearchParams(location.search);
      var f = qs.get('focus');
      var mj = qs.get('major');
      /* 全局搜索直达非默认大类：先切专业并加载该大类数据，再按 id 定位院校 */
      if (mj && MAJORS[mj] && mj !== CUR_MAJOR) {
        CUR_MAJOR = mj;
        var fmj = $('#fMajor'); if (fmj) fmj.value = mj;
        getApi().loadData().then(function (d) {
          DATA = d;
          rebuildMajorUI(); updateStat();
          applyKyUrlFilters(qs);
          var s = f ? DATA.schools.find(function (x) { return x.id === f; }) : null;
          if (s) $('#fSearch').value = s.name;
          renderResults();
          try { if (window.parent !== window) window.parent.postMessage({ type: 'hub-module-ready', module: 'kaoyan' }, location.origin); } catch (e) {}
        }).catch(function () { renderResults(); });
        return;
      }
      applyKyUrlFilters(qs);
      if (f) {
        var s = DATA.schools.find(function (x) { return x.id === f; });
        if (s) $('#fSearch').value = s.name;
      }
      renderResults();
    } catch (e) {}
  });
})();

/* ---------- 详情 ---------- */
function yearsBoxes(p) {
  const has = p.l && YEARS.some(y => p.l[y] > 0);
  if (!has) return p.la ? `<div class="years"><div class="ybox"><b class="warn">≈</b>${esc(p.la)}</div></div>` : '<span class="muted">暂无数据</span>';
  return `<div class="years">${YEARS.filter(y => p.l[y] > 0).map(y => `<div class="ybox"><b>${p.l[y]}</b>${y}年</div>`).join('')}</div>`;
}
function detailSec(sch, key) {
  const p = sch[key] || {};
  const nm = progCodeName(key);
  // 学费若按年收，补一个全程估算，方便和「万/全程」的院校横向比
  const feeCell = p.f
    ? esc(p.f) + (feeIsPerYear(p)
        ? `<span class="muted">（按 ${feeYears(p)} 年制约 ${feeTotalWan(p).toFixed(1)} 万全程${parseYears(p.d) ? '' : '，学制未核实按2年估'}）</span>`
        : '')
    : '<span class="muted">待核实</span>';
  return `<div class="detail-sec"><h4>${nm}</h4>
    <div class="kv">
      <span class="k">历年复试线</span><span>${yearsBoxes(p)}</span>
      ${p.line26 ? `<span class="k">2026复试线（原文）</span><span>${esc(p.line26)}</span>` : ''}
      ${p.plan ? `<span class="k">拟招人数</span><span>${esc(p.plan)}</span>` : ''}
      <span class="k">录取人数</span><span>${p.e ? esc(p.e) : '<span class="muted">—</span>'}</span>
      <span class="k">报名人数</span><span>${p.a ? esc(p.a) : '<span class="muted">—</span>'}</span>
      <span class="k">报录比</span><span>${p.ratio ? esc(p.ratio) : ratioText(p)}</span>
      <span class="k">学费</span><span>${feeCell}</span>
      <span class="k">学制</span><span>${p.d ? esc(p.d) : '—'}</span>
      <span class="k">初试数学</span><span>${p.m ? esc(p.m) : '<span class="muted">待核实</span>'}</span>
      <span class="k">专业课</span><span>${p.j ? esc(p.j) : '—'}</span>
      ${p.bk ? `<span class="k">参考书目</span><span>${esc(p.bk)}</span>` : ''}
      ${p.emp ? `<span class="k">就业 / 口碑</span><span>${esc(p.emp)}</span>` : ''}
      ${p.nt ? `<span class="k">备注</span><span>${esc(p.nt)}</span>` : ''}
      ${p.snap ? `<span class="k">核验快照</span><span>${esc(p.snap)}</span>` : ''}
    </div>
    ${(p.srcs && p.srcs.length) ? `<div class="linkrow">${p.srcs.slice(0, 6).map(u => `<a href="${esc(u)}" target="_blank" title="${esc(u)}">→ ${esc(hostOf(u))}</a>`).join('')}</div>` : ''}
  </div>`;
}
function openDetail(id) {
  const s = byId(id);
  if (!s) return;
  const q = encodeURIComponent(`${s.name} 研究生院 ${majorCfg().label}专硕 复试分数线 招生简章`);
  $('#detailModal').innerHTML = `
    <h3>${esc(s.name)} ${tagHtml(s.tags)} <button class="close-x" onclick="closeModal('detailMask')">✕</button></h3>
    <p class="muted" style="margin-bottom:14px">${esc(s.prov)} · ${esc(s.city || s.prov)}　|　数据参考年份：${esc(s.y || '—')}（整理自公开资料，务必核实）</p>
    ${s.noFinance ? `<div class="alert">⚠️ 本次核查未在招生专业目录中找到该校的${majorCfg().label}硕士招生信息。请以研招网最新目录为准，不要据此排除该校。</div>` : ''}
    ${s.z ? detailSec(s, 'z') : ''}
    ${s.x ? detailSec(s, 'x') : ''}
    ${s.note ? `<div class="detail-sec"><h4>综合备注</h4><p class="muted">${esc(s.note)}</p></div>` : ''}
    ${(s.sources && s.sources.length) ? `<div class="detail-sec"><h4>数据核实来源</h4>
      <div class="linkrow">${s.sources.map(u => `<a href="${esc(u)}" target="_blank" title="${esc(u)}">→ ${esc(hostOf(u))}</a>`).join('')}</div>
    </div>` : ''}
    <div class="linkrow">
      <a href="https://yz.chsi.com.cn/zsml/" target="_blank">→ 研招网硕士专业目录（查拟招人数）</a>
      <a href="https://www.bing.com/search?q=${q}" target="_blank">→ 搜索 ${esc(s.name)} 官方复试线/简章</a>
    </div>`;
  $('#detailMask').style.display = 'flex';
}
function closeModal(id) { $('#' + id).style.display = 'none'; }

/* ---------- 国家线 ---------- */
function renderNational() {
  const rows = DATA.national.rows || [];
  let html = `<table><thead><tr><th>年份</th><th>A 区总分</th><th>A 区单科（政/英）</th><th>A 区单科（数学/专业课）</th><th>B 区总分</th><th>说明</th></tr></thead><tbody>`;
  for (const r of rows) {
    html += `<tr><td><b>${r.year}</b></td>
      <td><b style="color:var(--brand)">${r.A.total}</b></td>
      <td>${r.A.s1}</td><td>${r.A.s2}</td>
      <td>${r.B ? r.B.total : '—'}</td>
      <td class="muted">${esc(r.note || '')}</td></tr>`;
  }
  html += '</tbody></table>';
  if (DATA.national.note) html += `<p class="muted" style="margin-top:10px">${esc(DATA.national.note)}</p>`;
  $('#nationalTable').innerHTML = html;
}

/* ---------- 历年真题（索引只在打开该页时加载，PDF 点击才请求） ---------- */
function renderPapers() {
  const box = $('#papersBox');
  if (!box) return;
  if (PAPERS_INDEX) { paintPapers(PAPERS_INDEX); return; }
  box.innerHTML = '<div class="muted">正在加载真题索引…</div>';
  fetch('papers/index.json', { cache: 'default' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { PAPERS_INDEX = j; paintPapers(j); })
    .catch(e => { box.innerHTML = '<div class="muted">真题索引加载失败：' + esc(e.message) + '</div>'; });
}
function paintPapers(j) {
  const box = $('#papersBox');
  const subjects = (j && j.subjects) || [];
  if (!subjects.length) { box.innerHTML = '<div class="muted">暂未收录真题。</div>'; return; }
  box.innerHTML = subjects.map(s => `<div class="card pp-card">
    <h3>${esc(s.label)}</h3>
    ${(s.years || []).map(y => `<div class="pp-year">
      <b class="pp-y">${y.year}</b>
      <div class="pp-links">${y.items
        ? y.items.map(it => `<a class="pp-link" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.label)}<small>${it.kb} KB</small></a>`).join('')
        : `<a class="pp-link pp-zip" href="${esc(y.zip)}" target="_blank" rel="noopener">往年合集下载<small>含 ${y.year} 年</small></a>`}
      </div></div>`).join('')}
  </div>`).join('') +
    `<p class="muted" style="margin-top:10px">${j.archive ? `近两年 PDF 从 GitHub 直链打开；更早年份打包在合集 ZIP（约 ${j.archive.mb} MB）中，下载后按科目/年份查找。` : ''} 资料仅供备考参考。</p>`;
}

/* ---------- 数据管理 ---------- */
function renderManage() {
  const kw = ($('#mSearch') ? $('#mSearch').value : '').trim().toLowerCase();
  const all = [...DATA.schools].sort((a, b) => (PROVS.indexOf(a.prov) - PROVS.indexOf(b.prov)) || a.name.localeCompare(b.name, 'zh'));
  const list = kw
    ? all.filter(s => s.name.toLowerCase().includes(kw) || (s.city || '').toLowerCase().includes(kw) || s.prov.includes(kw))
    : all;

  let html = `<table><thead><tr><th style="width:70px">省份</th><th>院校</th><th>层次</th><th style="width:80px">城市</th><th style="width:70px">年份</th><th style="width:80px">完整度</th><th style="width:150px">操作</th></tr></thead><tbody>`;
  for (const s of list) {
    html += `<tr><td>${esc(s.prov)}</td><td><b>${esc(s.name)}</b>${s.noFinance ? ' <span class="badge-nofin">未查到招生</span>' : ''}</td><td>${tagHtml(s.tags) || '—'}</td>
      <td class="muted">${esc(s.city || '')}</td><td class="muted">${esc(s.y || '—')}</td>
      <td class="muted" title="已填写的有效字段数">${filledCount(s)}</td>
      <td class="rowbtns"><button onclick="openEditor('${s.id}')">编辑</button><button class="danger" onclick="delSchool('${s.id}')">删除</button></td></tr>`;
  }
  html += '</tbody></table>';
  $('#manageTable').innerHTML = html;
  const cnt = $('#mCount');
  if (cnt) cnt.textContent = kw ? `匹配 ${list.length} / ${all.length} 所` : `共 ${all.length} 所`;
}
function delSchool(id) {
  const s = byId(id);
  if (!s) return;
  if (!confirm(`确定删除「${s.name}」吗？删除后可用「恢复内置数据」找回（会覆盖你的其他修改，建议先导出备份）。`)) return;
  DATA.schools = DATA.schools.filter(x => x.id !== id);
  persist(); renderManage(); renderResults(); updateStat();
  toast('已删除');
}

/* ---------- 编辑器 ---------- */
function field(label, inner, full) {
  return `<div class="field ${full ? 'full' : ''}"><label>${label}</label>${inner}</div>`;
}
function progForm(key, p) {
  const nm = progCodeName(key);
  const v = k => esc((p && p[k]) || '');
  const mathSel = v('m');
  const opt = (val, cur) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${val}</option>`;
  const mathOptions = ['不考数学', '待核实'].concat(majorCfg().math.map(m => m[1] === '考396经综' ? '396经济类综合' : m[1] === '考数学三' ? '303数学三' : m[1]))
    .map(o => opt(o, mathSel)).join('');
  const lineInputs = YEARS.map(y =>
    field(`${y} 年复试线`, `<input type="number" data-p="${key}" data-k="l_${y}" value="${p && p.l && p.l[y] ? p.l[y] : ''}" placeholder="${y > new Date().getFullYear() ? '尚未公布' : '空=未收录'}">`)
  ).join('');
  return `<fieldset><legend>${nm}</legend>
    <div class="form-grid">
      ${field('初试数学', `<select data-p="${key}" data-k="m">${mathOptions}</select>`)}
      ${field('专业课初试科目', `<input data-p="${key}" data-k="j" value="${v('j')}" placeholder="如：431金融学综合 / 802经济学综合">`)}
      ${field('学费', `<input data-p="${key}" data-k="f" value="${v('f')}" placeholder="如：6.8万/全程 或 8000元/年">`)}
      ${field('学制', `<input data-p="${key}" data-k="d" value="${v('d')}" placeholder="如：2年">`)}
      ${lineInputs}
      ${field('复试线（约数，无确切值时填）', `<input data-p="${key}" data-k="la" value="${v('la')}" placeholder="如：360-380">`)}
      ${field('录取人数', `<input data-p="${key}" data-k="e" value="${v('e')}" placeholder="如：2026年录取约90人（含调剂）">`)}
      ${field('报名人数', `<input data-p="${key}" data-k="a" value="${v('a')}" placeholder="如：2026年报名约560人">`)}
      ${field('专业课参考书目', `<input data-p="${key}" data-k="bk" value="${v('bk')}" placeholder="如：《公司理财》罗斯、《金融学》黄达">`, true)}
      ${field('就业方向 / 口碑', `<input data-p="${key}" data-k="emp" value="${v('emp')}" placeholder="如：券商投行、银行总行，华东地区认可度高">`, true)}
      ${field('备注', `<textarea data-p="${key}" data-k="nt" rows="2" placeholder="如：推免比例高、分学院招生等">${v('nt')}</textarea>`, true)}
    </div></fieldset>`;
}
function openEditor(id) {
  const isNew = !id;
  const s = isNew ? { id: 's' + Date.now(), name: '', prov: '北京', city: '', tags: [], y: String(new Date().getFullYear()), note: '', x: {}, z: {} } : JSON.parse(JSON.stringify(byId(id)));
  $('#editModal').innerHTML = `
    <h3>${isNew ? '添加院校' : '编辑：' + esc(s.name)} <button class="close-x" onclick="closeModal('editMask')">✕</button></h3>
    <div class="form-grid" style="margin-bottom:12px">
      ${field('院校名称 *', `<input id="eName" value="${esc(s.name)}" placeholder="如：中国人民大学">`)}
      ${field('省份', `<select id="eProv">${PROVS.map(p => `<option ${p === s.prov ? 'selected' : ''}>${p}</option>`).join('')}</select>`)}
      ${field('城市', `<input id="eCity" value="${esc(s.city)}" placeholder="如：北京">`)}
      ${field('数据参考年份', `<input id="eYear" value="${esc(s.y)}" placeholder="如：2025">`)}
      <div class="field full"><label>院校层次</label><div class="tag-checks">${ALL_TAGS.map(t =>
        `<label><input type="checkbox" class="eTag" value="${t}" ${(s.tags || []).includes(t) ? 'checked' : ''}>${t}</label>`).join('')}</div></div>
    </div>
    ${progForm('z', s.z)}${progForm('x', s.x)}
    ${field('综合备注', `<textarea id="eNote" rows="2">${esc(s.note)}</textarea>`, true)}
    <div class="form-foot">
      ${isNew ? '' : `<button class="danger" onclick="delSchool('${s.id}');closeModal('editMask')">删除该院校</button>`}
      <button onclick="closeModal('editMask')">取消</button>
      <button class="primary" onclick="saveEditor('${s.id}')">保存</button>
    </div>`;
  $('#editMask').style.display = 'flex';
}
function saveEditor(id) {
  const name = $('#eName').value.trim();
  if (!name) { alert('请填写院校名称'); return; }
  let s = byId(id);
  if (!s) { s = { id }; DATA.schools.push(s); }
  s.name = name;
  s.prov = $('#eProv').value;
  s.city = $('#eCity').value.trim();
  s.y = $('#eYear').value.trim();
  s.tags = [...document.querySelectorAll('.eTag:checked')].map(c => c.value);
  s.note = $('#eNote').value.trim();
  for (const key of ['x', 'z']) {
    const p = {};
    document.querySelectorAll(`[data-p="${key}"]`).forEach(el => {
      const k = el.dataset.k;
      if (k.startsWith('l_')) {
        const y = k.slice(2);
        p.l = p.l || {};
        if (el.value) p.l[y] = parseInt(el.value);
      } else {
        p[k] = el.value.trim();
        if (!p[k]) delete p[k];
      }
    });
    if (p.l && !Object.keys(p.l).length) delete p.l;
    s[key] = Object.keys(p).length ? p : {};
  }
  persist(); closeModal('editMask'); renderManage(); renderResults(); updateStat();
  toast('已保存');
}

/* ---------- 对比 ---------- */
function renderCompareBar() {
  const bar = $('#compareBar');
  if (!CMP.length) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  $('#compareList').innerHTML = CMP.map(id => {
    const s = byId(id);
    return s ? `<span>${esc(s.name)}<i onclick="toggleCmp('${id}')">✕</i></span>` : '';
  }).join('');
}
function toggleCmp(id) {
  const i = CMP.indexOf(id);
  if (i >= 0) CMP.splice(i, 1);
  else if (CMP.length >= 4) { toast('最多同时对比 4 所院校'); return; }
  else CMP.push(id);
  renderCompareBar();
  if (VIEW === 'query') renderResults();
}
// 对比表的数据来源：HTML 和 CSV 导出共用一份，避免两处逻辑走偏
function compareRows(schools, progKey) {
  const P = s => s[progKey] || {};
  return [
    ['层次', s => (s.tags || []).join(' / ')],
    ['复试线', s => { const p = P(s); const y = p.l && YEARS.find(y => p.l[y] > 0); return y ? `${p.l[y]}（${y}）` : (p.la ? `≈ ${p.la}` : ''); }],
    ['2026复试线（原文）', s => P(s).line26 || ''],
    ['拟招人数', s => P(s).plan || ''],
    ['录取人数', s => P(s).e || ''],
    ['报名 / 报录比', s => { const p = P(s); const r = ratioText(p); return (p.a ? p.a + ' · ' : '') + (r === '—' ? '' : r); }],
    ['报录比（官方）', s => P(s).ratio || ''],
    ['学费', s => P(s).f || ''],
    ['学制', s => P(s).d || ''],
    ['初试数学', s => P(s).m || ''],
    ['专业课', s => P(s).j || ''],
    ['参考书目', s => P(s).bk || ''],
    ['就业 / 口碑', s => P(s).emp || ''],
    ['备注', s => P(s).nt || ''],
    ['数据年份', s => s.y || '']
  ];
}
function toggleClamp(el) {
  const box = el.previousElementSibling;
  box.classList.toggle('open');
  el.textContent = box.classList.contains('open') ? '收起' : '展开';
}
/* ---------- 对比雷达图 ----------
 * 五个维度都是「越大越好」，各维度按本次所选院校中的最大值归一化（下限 0.08）。
 * 只用于横向比较，不是绝对评分；缺数据的维度按最低值处理，避免形状误导。 */
const RADAR_DEFS = [
  { k: '上岸友好', get: (s, p) => { const v = parseLineVal(p); return v ? 500 - v : null; } },
  { k: '学费友好', get: (s, p) => { const v = feeTotalWan(p); return isFinite(v) ? 60 - v : null; } },
  { k: '招生规模', get: (s, p) => parseCount(p.plan) || parseCount(p.e) },
  { k: '资料完整', get: s => filledCount(s) },
  { k: '科目友好', get: (s, p) => { const mm = String(p.m || ''); return /396/.test(mm) ? 3 : /数三|数学三/.test(mm) ? 2 : 2.2; } }
];
function radarSVG(schools, progKey) {
  const n = RADAR_DEFS.length, cx = 150, cy = 140, R = 95;
  const ang = i => -Math.PI / 2 + i * 2 * Math.PI / n;
  const raw = RADAR_DEFS.map(d => schools.map(s => d.get(s, s[progKey] || {})));
  const max = RADAR_DEFS.map((d, i) => Math.max(...raw[i].filter(v => v != null), 1));
  let bg = '';
  [0.25, 0.5, 0.75, 1].forEach(f => {
    const pts = RADAR_DEFS.map((_, i) => `${cx + Math.cos(ang(i)) * R * f},${cy + Math.sin(ang(i)) * R * f}`).join(' ');
    bg += `<polygon points="${pts}" fill="none" stroke="var(--line)" stroke-width="1"/>`;
  });
  RADAR_DEFS.forEach((d, i) => {
    const x = cx + Math.cos(ang(i)) * R, y = cy + Math.sin(ang(i)) * R;
    bg += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>`;
    const lx = cx + Math.cos(ang(i)) * (R + 24), ly = cy + Math.sin(ang(i)) * (R + 24);
    bg += `<text x="${lx}" y="${ly + 4}" text-anchor="middle" font-size="11" fill="var(--muted)">${d.k}</text>`;
  });
  let polys = '', dots = '';
  schools.forEach((s, si) => {
    const c = `var(--radar-${si % 4 + 1})`;
    const pts = RADAR_DEFS.map((d, i) => {
      const v = raw[i][si];
      const ratio = v == null ? 0.08 : Math.min(1, Math.max(0.08, v / max[i]));
      const x = cx + Math.cos(ang(i)) * R * ratio, y = cy + Math.sin(ang(i)) * R * ratio;
      dots += `<circle cx="${x}" cy="${y}" r="2.6" fill="${c}"/>`;
      return `${x},${y}`;
    }).join(' ');
    polys += `<polygon points="${pts}" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>`;
  });
  return `<svg viewBox="0 0 300 285" role="img" aria-label="五维对比雷达图">${bg}${polys}${dots}</svg>`;
}
function openCompare() {
  if (CMP.length < 2) { toast('请先勾选至少 2 所院校'); return; }
  const progKey = $('#fProgram').value || 'z';
  const schools = CMP.map(byId).filter(Boolean);
  const defs = compareRows(schools, progKey);

  // 全列都为空的行（如 4 所学校都没收录参考书目）不渲染，避免整行「—」占地方
  const rowsHtml = defs.map(([label, fn]) => {
    const vals = schools.map(fn);
    if (vals.every(v => !v)) return '';
    const tds = vals.map((v, i) => {
      // 层次行用彩色标签渲染（CSV 里仍是纯文本）
      if (label === '层次') return `<td>${tagHtml(schools[i].tags) || '<span class="muted">—</span>'}</td>`;
      if (!v) return '<td><span class="muted">—</span></td>';
      const long = String(v).length > 60;
      return `<td>${long
        ? `<div class="clamp">${esc(v)}</div><span class="more" onclick="toggleClamp(this)">展开</span>`
        : esc(v)}</td>`;
    }).join('');
    return `<tr><td>${label}</td>${tds}</tr>`;
  }).join('');

  const legend = schools.map((s, i) =>
    `<span class="li"><em style="background:var(--radar-${i % 4 + 1})"></em>${esc(s.name)}</span>`).join('');
  $('#compareModal').innerHTML = `
    <h3>院校对比（${progName(progKey)}） <button class="close-x" onclick="closeModal('compareMask')">✕</button></h3>
    <div class="toolbar">
      <button class="mini" onclick="exportCompare()">导出 CSV</button>
      <button class="mini" onclick="window.print()">打印 / 存 PDF</button>
      <span class="count">共 ${schools.length} 所</span>
    </div>
    <div class="radar-block">
      <div class="radar-svg">${radarSVG(schools, progKey)}</div>
      <div class="radar-side">
        <div class="radar-legend">${legend}</div>
        <p class="muted">五个维度按本次所选院校的相对表现归一化，越大越好，仅用于横向比较、不是绝对评分；缺数据的维度按最低值处理。鼠标悬停表格可展开被截断的长文本。</p>
      </div>
    </div>
    <table class="cmp-table"><thead><tr><th></th>${schools.map(s => `<th>${esc(s.name)}<br><small class="muted">${esc(s.city || s.prov)}</small></th>`).join('')}</tr></thead>
    <tbody>${rowsHtml}</tbody></table>`;
  $('#compareMask').style.display = 'flex';
}
function exportCompare() {
  const progKey = $('#fProgram').value || 'z';
  const schools = CMP.map(byId).filter(Boolean);
  if (!schools.length) return;
  const defs = compareRows(schools, progKey);
  const rows = [['对比项', ...schools.map(s => s.name)]]
    .concat(defs.map(([label, fn]) => [label, ...schools.map(fn)]));
  downloadFile(`院校对比-${progName(progKey)}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
  toast('已导出 CSV');
}

/* ---------- 备考时间线 ---------- */
const MILESTONES = [
  { start: '2026-09-01', end: '2026-10-31', d: '2026 年 9~10 月', t: '2027 招生简章 / 专业目录发布', x: '重点核对：是否改考 396、学费学制、拟招人数、参考书目变更。本工具的「2027 批次」数据就来自这个窗口。' },
  { start: '2026-10-09', end: '2026-10-12', d: '2026-10-09 ~ 10-12', t: '预报名', x: '每日 9:00—22:00；预报名信息与正式报名同等有效（教育部《2027 年全国硕士研究生招生工作管理规定》）。' },
  { start: '2026-10-15', end: '2026-10-24', d: '2026-10-15 ~ 10-24', t: '正式报名', x: '研招网每日 9:00—22:00，只能保留一条有效报名信息，逾期不补。' },
  { start: '2026-10-26', end: '2026-10-31', d: '2026 年 10 月下旬起（各省不同）', t: '材料审核（报名与网上确认一体化）', x: '2027 年起不设单独网上确认环节，报名时一并提交核验材料，由报考点集中审核；具体时间以各省／报考点公告为准（如山东为 10-26 9:00 至 10-31 17:00）。' },
  { start: '2026-12-09', end: '2026-12-20', d: '初试前十天左右（预计）', t: '准考证下载', x: '研招网自行下载，A4 白纸打印；开放时间以研招网通知为准。' },
  { start: '2026-12-19', end: '2026-12-20', d: '2026-12-19 ~ 12-20（教育部规定）', t: '初试', x: '19 日上午政治／管综、下午外语；20 日上午业务课一／专业基础综合、下午业务课二。' },
  { start: '2027-02-15', end: '2027-03-10', d: '2027 年 2 月底 ~ 3 月初（预计）', t: '初试成绩 + 国家线', x: '经济学门类国家线同期公布，可用「国家线参考」页对照；这也是本工具下一次大规模更新复试线的时点。' },
  { start: '2027-03-01', end: '2027-04-30', d: '2027 年 3~4 月', t: '复试线 / 复试 / 调剂', x: '34 所自划线院校 3 月上旬先行划线；调剂系统一般 3 月底开放，B 区院校可接 A 区调剂。' },
  { start: '2027-05-01', end: '2027-06-30', d: '2027 年 5~6 月', t: '拟录取公示', x: '关注目标院校研究生院公示，核对实际录取人数与推免占比。' }
];
function renderTimeline() {
  const now = new Date();
  const day = t => new Date(t + 'T23:59:59');
  const html = MILESTONES.map(m => {
    const done = now > day(m.end);
    const nowItem = !done && now >= day(m.start);
    return `<div class="tl-item ${done ? 'done' : ''} ${nowItem ? 'now' : ''}">
      <span class="tl-dot"></span>
      <div class="tl-date">${m.d}</div>
      <div class="tl-title">${m.t}${nowItem ? '<span class="badge-now">当前阶段</span>' : ''}</div>
      <div class="tl-desc">${m.x}</div>
    </div>`;
  }).join('');
  $('#timelineBox').innerHTML = html;

  // 数据更新状态：按各校参考年份统计，提醒用户数据的"新鲜度"
  const yc = {};
  DATA.schools.forEach(s => { const y = s.y || '未标注'; yc[y] = (yc[y] || 0) + 1; });
  const progs = DATA.schools.reduce((n, s) => n + (s.z ? 1 : 0) + (s.x ? 1 : 0), 0);
  const rows = Object.entries(yc).sort((a, b) => b[0].localeCompare(a[0])).map(([y, n]) => `<tr>
    <td class="num"><b>${esc(y)}</b></td><td class="num">${n}</td><td class="num">${Math.round(n / DATA.schools.length * 100)}%</td>
    <td class="muted">${y === '2026' ? '复试线与录取数据已固化' : y === '2027' ? '简章信息已核对' : '较早年份，仅存档'}</td></tr>`).join('');
  $('#yearStat').innerHTML = `<table><thead><tr><th>参考年份</th><th>院校数</th><th>占比</th><th>状态</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted" style="margin-top:10px">共 ${progs} 个招生方向（学硕 + 专硕）。2027 年的精确复试线要等 2027 年 3 月各校公布后才能更新；当前 2027 能确认的是<b>科目、学费、学制、拟招人数</b>，已按院校标注出处。</p>`;
}

/* ---------- 择校报告（打印存 PDF） ---------- */
function buildReport() {
  const progKey = $('#fProgram').value || 'z';
  const list = filteredSchools();
  if (!list.length) { toast('当前筛选没有院校，先放宽条件再生成'); return; }
  const now = new Date();
  const p2 = n => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;

  const condParts = [];
  const kw = $('#fSearch').value.trim(); if (kw) condParts.push(`关键词「${kw}」`);
  if ($('#fProv').value) condParts.push(`省份：${$('#fProv').value}`);
  if ($('#fTag').value) condParts.push(`层次：${$('#fTag').value}`);
  if ($('#fMath').value) condParts.push(`初试科目：${$('#fMath').selectedOptions[0].textContent}`);
  if ($('#fComplete') && $('#fComplete').value) condParts.push(`资料：${$('#fComplete').selectedOptions[0].textContent}`);
  const conds = condParts.join('；') || '全部院校';

  // 有预估分时按冲/稳/保分组，否则输出整张清单
  const withScore = SCORE != null
    ? list.map(s => ({ s, m: matchOf(parseLineVal(s[progKey] || {}), SCORE) })).filter(x => x.m)
    : null;
  const groupDef = [
    ['bao', '保底', '预估分高出复试线 15 分以上'],
    ['wen', '稳妥', '与预估分相差 0~15 分'],
    ['chong', '冲刺', '预估分低于复试线 0~15 分'],
    ['none', '差距大', '预估分低于复试线 15 分以上']
  ];
  const feeStr = p => { const w = feeTotalWan(p); return isFinite(w) ? Math.round(w * 10) / 10 + ' 万' : '—'; };
  const table = arr => `<table><thead><tr><th>院校</th><th>省份</th><th>方向</th><th>复试线</th><th>分差</th><th>学费全程</th><th>拟招</th><th>录取</th></tr></thead><tbody>${
    arr.map(({ s, m }) => {
      const p = s[progKey] || {};
      const y = p.l && YEARS.find(y => p.l[y] > 0);
      const e = parseCount(p.e);
      const pl = planShort(p) || (e ? e + ' 人' : '');
      return `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.prov)}</td><td>${progKey === 'z' ? '专硕' : '学硕'}</td>
        <td>${y ? p.l[y] + '（' + y + '）' : (p.la ? '≈ ' + esc(p.la) : '—')}</td>
        <td>${m ? (m.diff > 0 ? '+' : '') + m.diff : ''}</td>
        <td>${p.f ? feeStr(p) : '—'}</td>
        <td>${pl || '—'}</td>
        <td>${e ? e + ' 人' : '—'}</td></tr>`;
    }).join('')}</tbody></table>`;
  const sec = (title, sub, arr) => arr.length
    ? `<div class="r-sec"><h3>${title}（${arr.length} 所）</h3>${sub ? `<p class="r-note">${sub}</p>` : ''}${table(arr)}</div>` : '';

  let body;
  if (withScore) {
    const by = k => withScore.filter(x => x.m.key === k)
      .sort((a, b) => (parseLineVal(b.s[progKey] || {}) ?? 0) - (parseLineVal(a.s[progKey] || {}) ?? 0));
    body = groupDef.map(([k, label, desc]) => sec(label, desc, by(k))).join('')
      || '<div class="r-sec"><p class="r-note">没有院校能参与分数匹配（所选范围内缺精确复试线）。</p></div>';
  } else {
    body = sec('院校清单', '', list.map(s => ({ s })));
  }
  const favSec = FAV.size ? sec('已收藏院校', '', DATA.schools.filter(s => FAV.has(s.id)).map(s => ({ s }))) : '';
  const kpis = `<div class="r-kpi">
    <div><b>${list.length}</b><span>符合条件院校</span></div>
    ${withScore ? `<div><b>${withScore.length}</b><span>可参与分数匹配</span></div>
    ${groupDef.map(([k, label]) => `<div><b>${withScore.filter(x => x.m.key === k).length}</b><span>${label}</span></div>`).join('')}` : ''}
  </div>`;

  const deepNote = ['cs', 'law', 'edu', 'mpacc'].includes(CUR_MAJOR)
    ? '<br>其中计算机 / 法律 / 教育 / 会计四类为 2026-11-24 官方逐校核验：2026 复试线原文、学费与拟招均来自校方页面，报录比仅在校方公布时填写。'
    : '';
  $('#report').innerHTML = `
    <div class="r-title">${majorCfg().label}考研择校报告</div>
    <div class="r-sub">生成时间 ${dateStr} · ${progCodeName(progKey)} · 数据版本 v${esc(String(DATA.version || '?'))}</div>
    <div class="r-sec"><h3>筛选条件</h3><p class="r-note">${esc(conds)}${SCORE != null ? `；预估总分 <b>${SCORE}</b> 分` : ''}</p>${kpis}</div>
    ${body}${favSec}
    <div class="r-foot">数据来源：研招网（yz.chsi.com.cn）、各院校研究生院官网、当年招生简章及公开报道，整理自「前程指北·考研择校」。${deepNote}<br>
    本报告仅供择校参考，不构成报考建议；复试线、学费、招生人数每年变化，报考前务必以研招网和目标院校当年招生简章为准。标记「—」表示公开渠道无可靠数据，本工具不编造数字。</div>`;
  document.body.classList.add('report-mode');
  try { window.print(); } catch (e) {}
  document.body.classList.remove('report-mode');
}

/* ---------- 持久化 & 初始化 ---------- */
async function persist() { await getApi().saveData(DATA); }
function updateStat() {
  const n = DATA.schools.length;
  const provs = new Set(DATA.schools.map(s => s.prov)).size;
  // 字段完整度透明化：当前大类专硕侧（无专硕则学硕侧）的学费/拟招/复试线覆盖率
  const side = majorCfg().z ? 'z' : 'x';
  const ok = v => !!(v && !/^待核实/.test(String(v)));
  const has = (s, k) => {
    const p = s[side]; if (!p) return false;
    const v = p[k];
    if (k === 'l') return !!(v && Object.keys(v).length);
    return ok(v);
  };
  const hasPlan = s => { const p = s[side]; return !!(p && (ok(p.plan) || ok(p.e))); };
  const pct = k => n ? Math.round(DATA.schools.filter(s => has(s, k)).length / n * 100) : 0;
  const planPct = n ? Math.round(DATA.schools.filter(hasPlan).length / n * 100) : 0;
  $('#statLine').innerHTML = `共收录 <b style="color:var(--brand)">${n}</b> 所院校<br>覆盖 ${provs} 个省市 · 数据仅供参考` +
    `<div class="ky-cov">字段完整度 学费 <b>${pct('f')}%</b> · 拟招 <b>${planPct}%</b> · 复试线 <b>${pct('l')}%</b>` +
    `<a class="ky-cov-link" href="https://yz.chsi.com.cn/zsml/" target="_blank" rel="noopener" title="缺口以各校当年官方简章为准">查官方简章 →</a></div>`;
}

async function init() {
  if (WEB_MODE) document.body.classList.add('web-mode');
  DATA = await getApi().loadData();
  if (DATA._migration) {
    const m = DATA._migration;
    delete DATA._migration;
    setTimeout(() => toast(
      m.mode === 'replace'
        ? `数据已更新至 v${m.to}：共收录 ${m.total} 所院校`
        : m.mode === 'skipped'
          ? '数据备份失败，本次未自动更新（原数据未改动）'
          : `数据已更新至 v${m.to}：新增院校已并入，你的 ${m.kept} 所自定义数据已保留`
    ), 800);
  }
  $('#fProv').innerHTML = '<option value="">全部省份</option>' + PROVS.map(p => `<option>${p}</option>`).join('');

  // 专业大类选择器（方案A）
  const fm = $('#fMajor');
  if (fm) {
    const groups = {};
    for (const [k, v] of Object.entries(MAJORS)) (groups[v.cat] = groups[v.cat] || []).push([k, v]);
    fm.innerHTML = Object.entries(groups).map(([cat, arr]) =>
      `<optgroup label="${cat}">` + arr.map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('') + '</optgroup>').join('');
    fm.value = CUR_MAJOR;
    fm.addEventListener('change', async () => {
      CUR_MAJOR = fm.value; CMP = [];
      DATA = await getApi().loadData();
      rebuildMajorUI(); renderResults(); updateStat();
      if (VIEW === 'national') renderNational();
      if (VIEW === 'fav') renderFav();
      toast('已切换：' + majorCfg().label);
    });
  }
  rebuildMajorUI();

  document.querySelectorAll('.nav-btn').forEach(b => b.onclick = () => {
    document.querySelectorAll('.nav-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    VIEW = b.dataset.view;
    document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
    $('#view-' + VIEW).style.display = 'block';
    if (VIEW === 'national') renderNational();
    if (VIEW === 'manage') renderManage();
    if (VIEW === 'fav') renderFav();
    if (VIEW === 'timeline') renderTimeline();
    if (VIEW === 'papers') renderPapers();
  });
  document.querySelectorAll('#themeSeg [data-t]').forEach(b => b.onclick = () => setTheme(b.dataset.t));
  const tintSelects = () => document.querySelectorAll('.filters select').forEach(sel =>
    sel.classList.toggle('nondefault', !!sel.value));
  document.querySelectorAll('.filters select').forEach(sel => sel.addEventListener('change', tintSelects));
  tintSelects();
  const btnReport = $('#btnReport'); if (btnReport) btnReport.onclick = buildReport;
  const btnFavCsv = $('#btnFavCsv'); if (btnFavCsv) btnFavCsv.onclick = exportFavCsv;

  ['#fSearch', '#fProv', '#fTag', '#fProgram', '#fMath', '#fSort', '#fComplete'].forEach(sel => {
    const el = $(sel); if (!el) return;
    el.addEventListener('input', renderResults);
    el.addEventListener('change', renderResults);
  });
  $('#fFav').addEventListener('change', renderResults);
  if ($('#fFit')) $('#fFit').addEventListener('change', renderResults);

  // 分数匹配：输入预估总分 → 每张卡片标注 冲/稳/保
  if ($('#fScore')) {
    $('#fScore').addEventListener('input', () => {
      const v = parseFloat($('#fScore').value);
      SCORE = isFinite(v) && v > 0 ? v : null;
      const fit = $('#fFit'); if (fit && SCORE == null) fit.checked = false;
      if (SCORE != null && $('#fSort').value === 'default') $('#fSort').value = 'diff';
      renderResults();
    });
  }
  if ($('#btnClearScore')) $('#btnClearScore').onclick = () => {
    $('#fScore').value = ''; SCORE = null;
    if ($('#fFit')) $('#fFit').checked = false;
    $('#fSort').value = 'default';
    renderResults();
  };
  if ($('#btnExportCsv')) $('#btnExportCsv').onclick = exportCurrentCsv;
  if ($('#btnCopyFilterLink')) $('#btnCopyFilterLink').onclick = kyCopyFilterLink;
  if ($('#mSearch')) $('#mSearch').addEventListener('input', renderManage);

  $('#btnCompare').onclick = openCompare;
  $('#btnClearCompare').onclick = () => { CMP = []; renderCompareBar(); };
  $('#btnAdd').onclick = () => openEditor(null);
  $('#btnExport').onclick = async () => { const r = await getApi().exportData(DATA); if (r) toast('已导出' + (r === 'downloaded' ? '（浏览器模式下载）' : '：' + r)); };
  $('#btnImport').onclick = async () => {
    const r = await getApi().importData();
    if (!r) return;
    if (r.error) { alert(r.error); return; }
    DATA = r; renderManage(); renderResults(); updateStat(); toast('导入成功');
  };
  $('#btnOpenDir').onclick = () => getApi().openDataDir();
  $('#btnReset').onclick = async () => {
    if (!confirm('恢复内置数据会覆盖你的全部修改（含自行添加的院校），建议先导出备份。确定继续？')) return;
    DATA = await getApi().resetData();
    renderManage(); renderResults(); updateStat(); toast('已恢复内置数据');
  };

  renderResults(); updateStat();
  /* 通知外壳：首屏数据已渲染完，可以撤掉骨架 */
  try { if (window.parent !== window) window.parent.postMessage({ type: 'hub-module-ready', module: 'kaoyan' }, location.origin); } catch (e) {}
}

init();
