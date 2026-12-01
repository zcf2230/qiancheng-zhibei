/* 实习网申通 —— 主逻辑（金融 / 理工 / 人文社科 / 艺术） */
(function () {
  "use strict";

  var DATA = window.DATA || { updatedAt: "", companies: [], channels: {}, guides: [] };
  var LS_KEY = "internship_progress_v1";
  var FAV_KEY = "internship_favorites_v1";
  var SEASON_KEY = "itr_season_v1";
  var activeSeason = "winter";
  try {
    activeSeason = localStorage.getItem(SEASON_KEY) === "summer" ? "summer" : "winter";
  } catch (e) {}
  function loadFavorites() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY)) || {}; } catch (e) { return {}; }
  }
  var favorites = loadFavorites();
  function saveFavorites() { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); }
  function isFav(id) { return !!favorites[id]; }
  var STAGES = [
    { key: "none", label: "未投递" },
    { key: "applied", label: "网申中" },
    { key: "written", label: "已笔试" },
    { key: "interview", label: "已面试" },
    { key: "offer", label: "已Offer" },
    { key: "drop", label: "放弃" }
  ];

  /* ---------- 工具 ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  /* ---------- 主题：浅色 / 深色 / 随系统 ----------
     选择存在 localStorage（key: itr_theme），电脑手机各自记住自己的选择。
     「随系统」由这里监听系统主题变化后代为切换，CSS 只认 <html data-theme>。 */
  var THEME_KEY = "itr_theme";
  function systemDark() {
    return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function savedTheme() {
    try {
      var t = localStorage.getItem(THEME_KEY) || "light";
      return (t === "light" || t === "dark" || t === "auto") ? t : "light";
    } catch (e) { return "light"; }
  }
  function applyTheme() {
    var t = savedTheme();
    document.documentElement.dataset.theme = t === "auto" ? (systemDark() ? "dark" : "light") : t;
    $$("#themeSwitch button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.tv === t);
    });
  }
  function setTheme(t) {
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    applyTheme();
    try { if (window.parent !== window) window.parent.postMessage({ type: 'hub-theme-changed', theme: t }, location.origin); } catch (e) {}
  }
  window.HubTheme = { get: savedTheme, set: setTheme };
  // 脚本在 body 末尾执行，报头已存在：立即应用并绑定开关
  applyTheme();
  (function () {
    var ts = document.getElementById("themeSwitch");
    if (ts) ts.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tv]");
      if (b) setTheme(b.dataset.tv);
    });
    var mq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
    if (mq) {
      if (mq.addEventListener) mq.addEventListener("change", applyTheme);
      else if (mq.addListener) mq.addListener(applyTheme);   // 旧 Safari
    }
  })();

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveProgress(p) { localStorage.setItem(LS_KEY, JSON.stringify(p)); }
  var progress = loadProgress();

  /* ---------- 模糊日期解析：'10月中旬' / '11月底' / '10月中旬-11月中旬' / '全年滚动' ---------- */
  var DAY_OF = { "上旬": 6, "中旬": 15, "下旬": 24, "初": 3, "中": 15, "底": 27, "末": 27 };
  function parseOne(str, type) {
    if (!str) return null;
    var s = String(str).replace(/约|左右|2026年|2027年|每年|前后/g, "").trim();
    // 少数条目以官方公告的确切日期开头（如 "2026-08-28（2027届批已启动）"），
    // 这种直接按字面年份解析；只匹配开头，否则会把括号里的历史参照日期当成批次时间
    var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
    // 支持「10月25日」这种确切日期；只写月份时沿用旧行为（按 10 号估算）
    var m = s.match(/(\d{1,2})\s*月(?:\s*(上旬|中旬|下旬|初|中|底|末)|\s*(\d{1,2})\s*日)?/);
    if (!m) return null;
    var month = parseInt(m[1], 10);
    var day = m[2] ? DAY_OF[m[2]] : (m[3] ? parseInt(m[3], 10) : 10);
    if (!day) day = 15;
    var year;
    // 2027 届秋招最早 6 月就启动，整个申请季都在 2026 年；跨年的截止日由 parseWindow 顺延
    if (/秋招|校招|校园招聘/.test(String(type || ""))) year = 2026;
    else if (type && type.indexOf("暑期") >= 0) year = month >= 9 ? 2026 : 2027;
    else year = month >= 9 ? 2026 : 2027; // 9-12月属2026年申请季，1-8月属2027年
    return new Date(year, month - 1, day);
  }
  function isRolling(str) { return /全年|滚动|长期|随时|常年在招/.test(String(str || "")); }
  // 「招满即止」是截止方式，不是截止日期：这类批次应保持「开放中」，不能按一个月后自动判为已截止
  function isUntilFilled(str) { return /招满即止|额满即止|岗位满即止/.test(String(str || "")); }
  // 解析一个批次的窗口 -> {open:Date, close:Date, rolling:bool}
  function parseWindow(openStr, closeStr, type) {
    if (isRolling(openStr)) return { rolling: true };
    var open = parseOne(openStr, type);
    if (!open) return (isRolling(closeStr) || isUntilFilled(closeStr)) ? { rolling: true } : null;
    var close = parseOne(closeStr, type);
    // 「招满即止」是截止方式，不参与日期推断；否则「约10-11月」会被当成精确到 11 月 10 日，
    // 到 11 月 10 日当天就会误显示「今天截止」。
    if (!close && openStr && !isUntilFilled(closeStr)) {
      var parts = String(openStr).split(/[-—–~至]|到/);
      if (parts.length === 2) {
        var left = parts[0], right = parts[1];
        if (!/月/.test(left) && /月/.test(right)) left += "月";
        var rangeOpen = parseOne(left, type), rangeClose = parseOne(right, type);
        if (rangeOpen && rangeClose) { open = rangeOpen; close = rangeClose; }
      }
    }
    if (close && close < open) close = new Date(close.getFullYear() + 1, close.getMonth(), close.getDate());
    var untilFilled = !close && isUntilFilled(closeStr);
    return { open: open, close: close || (untilFilled ? null : new Date(open.getFullYear(), open.getMonth() + 1, open.getDate())), rolling: false, untilFilled: untilFilled };
  }
  function daysBetween(a, b) { return Math.round((b - a) / 86400000); }

  function isSummerBatch(b) { return /暑期/.test(String((b && b.type) || "")); }
  function summerBatches(c) { return (c.batches || []).filter(isSummerBatch); }
  function seasonBatches(c) { return activeSeason === "summer" ? summerBatches(c) : (c.batches || []); }
  function displayBatches(c) {
    if (activeSeason === "summer") return summerBatches(c);
    return c.batches || [];
  }

  /* ---------- 公司状态计算 ---------- */
  function companyWindows(c) {
    var out = [];
    seasonBatches(c).forEach(function (b) {
      var w = parseWindow(b.open, b.close, b.type);
      if (w) out.push({ batch: b, w: w });
    });
    return out;
  }
  // 返回 {state: 'opening'|'rolling'|'soon'|'closed'|'unknown', days: n, best: {batch,w}}
  function companyStatus(c) {
    var wins = companyWindows(c);
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var best = null, order = { opening: 0, rolling: 1, soon: 2, unknown: 3, closed: 4 };
    wins.forEach(function (it) {
      var st;
      if (it.w.rolling) st = { state: "rolling", days: 0 };
      else {
        var o = it.w.open, cl = it.w.close;
        if (o && today >= o && (!cl || today <= cl)) st = { state: "opening", days: cl ? daysBetween(today, cl) : null };
        else if (o && today < o) st = { state: "soon", days: daysBetween(today, o) };
        else if (cl && today > cl) st = { state: "closed", days: null };
        else st = { state: "unknown", days: null };
      }
      if (!best || order[st.state] < order[best.state] ||
          (st.state === "soon" && best.state === "soon" && st.days < best.days)) {
        st.batch = it; best = st;
      }
    });
    if (!best) best = { state: "unknown", days: null, batch: null };
    return best;
  }
  /* 状态缓存 —— 搜索卡顿的元凶之一。
     companyStatus() 每次都要构造 Date、解析批次时间字符串，而一次列表渲染会调用它**上万次**：
     筛选遍历 1064 次 + 排序里每次比较算 2 次（1000+ 次比较）+ 渲染 1064 次。
     状态只取决于 c.batches 和「今天」，一次会话内不会变，所以按 id 缓存一次就够。
     实测：这一步把单次搜索的 JS 耗时从 ~900ms 降到几十毫秒。 */
  var STATUS_CACHE = Object.create(null);
  function statusOf(c) {
    var k = activeSeason + ":" + (c.id || c.name);
    var s = STATUS_CACHE[k];
    if (!s) { s = STATUS_CACHE[k] = companyStatus(c); }
    return s;
  }

  /* 搜索用的「可搜文本」也按公司缓存一次（小写）。
     原来每次输入都现拼 10 个字段再 toLowerCase()，1064 家 × 约 1KB = 每次按键 1MB 字符串分配，
     搜索时的卡顿很大一部分来自这里。 */
  var HAY_CACHE = Object.create(null);
  function haystack(c) {
    var k = c.id || c.name;
    var h = HAY_CACHE[k];
    if (h === undefined) {
      h = HAY_CACHE[k] = [c.name, c.subcategory, (c.cities || []).join(" "), c.major, c.skills, c.degree,
        c.biz, c.jobs, c.scale, c.note, (c.disciplines || []).join(" "), (c.tags || []).join(" ")].join(" ").toLowerCase();
    }
    return h;
  }
  function statusLabel(st) {
    switch (st.state) {
      case "opening":
        if (st.days == null) return "预计开放中";
        if (st.days <= 0) return "今天截止";
        return st.days <= 30 ? "预计开放中 · 剩 " + st.days + " 天" : "预计开放中";
      case "rolling": return "常年滚动招聘";
      case "soon": return st.days === 0 ? "预计即将开放" : "约 " + st.days + " 天后开放";
      case "closed": return "往年批次已截止";
      default: return "时间待更新";
    }
  }
  function statusClass(st) {
    return { opening: "status-open", rolling: "status-open", soon: "status-soon", closed: "status-closed", unknown: "status-unknown" }[st.state];
  }
  function cardBorderClass(st) {
    return { opening: "opening", rolling: "opening", soon: "soon", closed: "", unknown: "" }[st.state];
  }

  /* ---------- 「小而美公司」分类：通用用人要求兜底 ----------
     596 家中小机构没法逐家核实用人要求，把共性部分按细分领域写在这里，
     渲染时只填该家为空的字段——逐家拿到官方信息时，直接写进数据即可覆盖。
     全部条目标可信度「低」，详情页底部会注明这是同类机构通用规律推断。 */
  var SB_SOURCE = "机构名单与主营方向整理自公开资料（公司官网、监管持牌/备案名单、行业榜单等）；" +
    "用人要求为同类机构通用规律推断，未经该机构官方确认，投递前请以官网为准";
  var SB_DEFAULTS = {
    "量化私募": {
      degree: "以硕士/博士在读为主，数学、物理、计算机、统计背景优先",
      major: "数学/统计/物理/计算机/金融工程等理工科背景为主",
      certs: "无硬性证书要求",
      skills: "Python/C++、机器学习、统计建模、算法与数据结构",
      retention: "多为长期日常实习后转正，实习是主要招聘入口"
    },
    "私募证券": {
      degree: "投研岗以硕士在读为主，偏好有相关行业研究经历",
      major: "金融/经济/财会，理工科复合背景加分",
      certs: "CFA/CPA 加分",
      skills: "财务分析、行业研究、Wind、研究报告写作",
      retention: "实习表现优秀可转正，投研岗多为长期实习考察"
    },
    "PE·VC": {
      degree: "本科及以上，投资岗偏好硕士在读",
      major: "金融/经济/理工复合，偏好有产业或投行实习经历",
      certs: "CFA/CPA 加分",
      skills: "行业研究、财务与估值建模、Wind/企查查、PPT",
      retention: "投资岗以实习转正为主要入口"
    },
    "中小公募资管": {
      degree: "研究岗硕士及以上为主，销售与运营岗本科可投",
      major: "金融/经济/财会/统计",
      certs: "基金从业资格优先，CFA/CPA 加分",
      skills: "Wind、财务分析、渠道沟通，量化岗需 Python",
      retention: "研究员岗多通过长期实习选拔后转正"
    },
    "精品投行FA": {
      degree: "本科及以上，大四保研/研一时间充裕者优先",
      major: "金融/经济/财会，理工科复合加分",
      certs: "无硬性证书要求，CFA/CPA 加分",
      skills: "Excel 财务模型、PPT、行业研究、英文材料阅读",
      retention: "暑期/日常实习转正是主要招聘入口"
    },
    "中小券商": {
      degree: "研究所与投行岗硕士优先，部分实习岗本科可投",
      major: "金融/经济/财会/法律，理工复合加分",
      certs: "证券从业资格优先，CPA/CFA/法考加分",
      skills: "Wind、Excel、PPT、财务建模、报告写作",
      retention: "研究所实习通过答辩或考核后可留用"
    },
    "精品咨询研究": {
      degree: "本科及以上，硕士优先",
      major: "专业不限，金融/经济/统计/管理优先",
      certs: "无硬性证书要求",
      skills: "案头研究、专家访谈、Excel/PPT、英文报告",
      retention: "实习转正为主，表现优秀可提前拿全职 Offer"
    },
    "评级信评": {
      degree: "硕士优先，财务或金融背景",
      major: "金融/经济/财会",
      certs: "CPA/CFA 加分",
      skills: "财务分析、Excel、信用评级与行业分析方法",
      retention: "实习后转正是常见入口"
    },
    "金融科技数据": {
      degree: "本科及以上，技术岗偏好硕士",
      major: "金融/经济/统计/计算机，复合背景优先",
      certs: "无硬性证书要求",
      skills: "Excel/SQL、数据分析、产品运营，研发岗需编程",
      retention: "实习转正与社招并行"
    },
    "消费金融": {
      degree: "本科及以上",
      major: "金融/经济/财会/统计/计算机",
      certs: "无硬性证书要求",
      skills: "数据分析、风控逻辑、Excel/SQL、产品沟通",
      retention: "校招生培养体系较完整，实习可转正"
    },
    "融资租赁": {
      degree: "本科及以上（业务岗接受应届本科）",
      major: "金融/经济/财会/市场营销，业务岗专业不限",
      certs: "无硬性证书要求",
      skills: "客户开发、财务与资信分析、Excel、沟通谈判",
      retention: "业务岗以校招+实习为主，业绩考核明确"
    },
    "保险资管": {
      degree: "本科及以上，精算岗偏好硕士",
      major: "金融/保险/精算/统计，健康险相关可接受医学背景",
      certs: "精算师/CPA 等加分",
      skills: "精算与数据分析、Excel、产品与合规、沟通",
      retention: "校招与实习并行"
    },
    "城商行农商行": {
      degree: "本科及以上（应届）",
      major: "金融/经济/财会/管理，多数岗位专业不限",
      certs: "银行从业资格优先",
      skills: "Excel、沟通与营销、基础财务分析",
      retention: "管培生/校招生培养体系完整，转正率高"
    },
    "信托AMC": {
      degree: "硕士优先",
      major: "金融/经济/财会/法律",
      certs: "CPA/法考加分",
      skills: "财务与尽调分析、Excel、法律与合规基础",
      retention: "实习表现优秀可转正"
    },
    "会计师事务所": {
      degree: "本科及以上（应届）",
      major: "会计/财会/审计/金融，多数岗位专业不限",
      certs: "CPA 通过部分科目优先",
      skills: "会计准则与审计流程、Excel、CPA 科目学习",
      retention: "实习转正是主要入口，CPA 通过科目有加分"
    },
    "金融基础设施": {
      degree: "硕士及以上为主",
      major: "金融/经济/统计/计算机",
      certs: "证券/基金从业资格优先",
      skills: "数据分析、行业研究、规则文档理解",
      retention: "以校招为主，事业/公司制平台"
    }
  };
  /* ---------- 原有 7 个分类扩充分类的用人要求兜底 ----------
     与「小而美公司」同理：这批新增条目不再逐条重复写通用用人要求，
     按**主分类**兜底；逐家拿到官方口径时直接写进数据即可覆盖。
     可信度由数据里的 confidence 决定（带公开报道口径的标「中」，其余「低」）。 */
  var EXTRA_SOURCE = "公司公开信息（官网 / 招聘公告 / 公开报道）整理；" +
    "批次时间为同类机构规律推算，用人要求为同主分类通用规律，未逐家核实";
  var EXTRA_DEFAULTS = {
    "券商/投行": {
      degree: "研究所与投行岗硕士优先，部分实习岗本科可投",
      major: "金融/经济/财会/法律，理工复合加分",
      certs: "证券从业资格优先，CPA/CFA/法考加分",
      skills: "Wind、Excel、PPT、财务建模、报告写作",
      retention: "实习表现优秀可留用，暑期实习是留用主渠道"
    },
    "基金/资管/PE·VC": {
      degree: "研究/投资岗硕士及以上为主，销售与运营岗本科可投",
      major: "金融/经济/财会/统计，理工复合加分",
      certs: "基金从业资格优先，CFA/CPA 加分",
      skills: "Wind、财务分析、财务与估值建模，量化岗需 Python",
      retention: "研究员与投资岗主要靠长期实习转正"
    },
    "银行/保险/信托": {
      degree: "本科及以上（应届），总行与管培生岗偏好硕士",
      major: "金融/经济/财会/管理/计算机，部分岗位专业不限",
      certs: "银行从业/证券从业资格优先，精算岗看精算师考试科目",
      skills: "Excel、沟通与营销、基础财务分析，科技岗需 SQL 或编程",
      retention: "校招培养体系完整，实习表现优秀可留用"
    },
    "四大/咨询": {
      degree: "本科及以上，硕士优先",
      major: "专业不限，财会/金融/经济/统计/管理优先",
      certs: "会计线看 CPA 通过科目，咨询线无硬性证书要求",
      skills: "Excel/PPT、案头研究、财务分析、英文报告",
      retention: "实习转正是主要入口，寒假实习表现好可锁定后续机会"
    },
    "大厂/金融科技": {
      degree: "本科及以上，技术/数据岗偏好硕士",
      major: "金融/经济/统计/计算机，复合背景优先",
      certs: "无硬性证书要求",
      skills: "数据分析（SQL/Python）、产品与运营思维，财务岗看 Excel 建模",
      retention: "暑期实习是主要入口，实习转正比例较高"
    },
    "上市公司": {
      degree: "本科及以上，总部职能岗偏好硕士",
      major: "财会/金融/经济/法律/管理，行业对口专业加分",
      certs: "CPA/CFA 加分，证券事务岗看董秘资格",
      skills: "财务分析、Excel、财务建模，证券事务岗需写作与信息披露基础",
      retention: "以校招与实习转正为主，总部职能岗机会少于金融机构"
    },
    "央国企": {
      degree: "本科及以上，多数单位偏好硕士",
      major: "金融/经济/财会/管理/法律，理工科对口专业加分",
      certs: "部分岗位看 CPA/CFA 等职业资格",
      skills: "财务与资金管理、数据分析、公文写作与合规意识",
      retention: "以校招为主，部分单位有统一笔试与政审环节"
    }
  };

  /* ---------- 新增非经管学科的用人要求兜底 ----------
     与上面两套同理：逐家只写最确定的机构信息与专业方向，
     通用学历/技能/待遇按行业写在这里；拿到官方口径时直接写进数据覆盖。 */
  var DISC_SOURCE = "机构/公司官网与公开招聘信息整理（2026-11 汇总）；" +
    "批次时间按行业往年规律估算，用人要求为同类岗位通用规律，未逐家核实";
  var DISC_DEFAULTS = {
    "互联网/科技": {
      degree: "本科及以上，研发/算法岗硕士优先",
      certs: "无硬性证书要求",
      skills: "研发岗：数据结构与算法、Java/C++/Go/Python；产品运营岗：SQL、数据分析、沟通协作",
      english: "CET-4 起，部分海外业务岗要求 CET-6 或流利英语",
      writtenTest: "有：技术岗在线编程/专业题，非技术岗以测评为主",
      interviews: "约2-3轮：业务/技术面 + HR 面",
      salary: "约200-400元/天，技术岗偏上限",
      housing: "餐补/房补以 offer 为准",
      retention: "暑期实习是主要转正通道，日常实习表现优秀可走绿色通道"
    },
    "智能制造/新能源": {
      degree: "本科及以上，研发岗硕士优先",
      major: "机械/车辆/电气/材料/自动化等工科，职能岗看对口专业",
      certs: "无硬性证书要求",
      skills: "CAD/CAE、编程（Python/MATLAB）、工艺与项目管理基础",
      english: "CET-4 起，研发岗需阅读英文技术资料",
      writtenTest: "有：部分岗位专业笔试+综合测评",
      interviews: "约2轮：专业面 + HR 面",
      salary: "约150-300元/天",
      housing: "部分厂区提供宿舍/餐补",
      retention: "以校招为主，实习表现优秀可优先录用"
    },
    "传媒/文化": {
      degree: "本科及以上，采编岗硕士优先",
      certs: "无硬性，记者证/普通话证书加分",
      skills: "采访写作、选题策划、视频剪辑、新媒体运营",
      english: "CET-6 起，国际传播岗要求更高",
      writtenTest: "有：采编岗新闻写作/时政常识，运营岗多为测评",
      interviews: "约2轮：业务面 + HR 面",
      salary: "约100-250元/天",
      housing: "不包住宿",
      retention: "表现优秀可校招留用/推荐"
    },
    "律所/法务": {
      degree: "本科及以上，红圈所实习偏好法学硕士/LLM",
      major: "法学（民商法/经济法/国际法优先）",
      certs: "法律职业资格优先",
      skills: "法律检索、合同审阅、法律文书写作、英语工作能力",
      english: "CET-6 以上，涉外业务要求雅思/托福",
      writtenTest: "部分所有笔试：案例分析/中英互译",
      interviews: "约2轮：律师面 + 合伙人面",
      salary: "约150-400元/天（红圈所偏高）",
      housing: "不包住宿",
      retention: "实习3-6个月，表现优秀可留用/校招转正"
    },
    "教育培训": {
      degree: "本科及以上，主讲/教研岗硕士优先",
      major: "专业不限，学科对口/师范类优先",
      certs: "教师资格证优先",
      skills: "学科功底、表达与课堂掌控、课件制作",
      english: "英语教师岗要求专八/雅思 7+",
      writtenTest: "有：学科笔试+试讲",
      interviews: "约2-3轮：试讲 + 业务面",
      salary: "约100-300元/天，主讲课时费另计",
      housing: "不包住宿，部分校区有餐补",
      retention: "实习转正/续签为主"
    },
    "医药健康": {
      degree: "本科及以上，研发岗硕士/博士优先",
      major: "药学/生物/医学/化学/生物医学工程",
      certs: "无硬性，GCP/执业药师/临床相关资格加分",
      skills: "实验操作、文献检索、数据分析、GMP/临床规范",
      english: "CET-6，研发岗需阅读英文文献",
      writtenTest: "部分岗位有专业笔试/测评",
      interviews: "约2轮：专业面 + HR 面",
      salary: "约150-300元/天",
      housing: "部分园区提供宿舍/餐补",
      retention: "实习转正/校招"
    },
    "设计/广告/艺术": {
      degree: "本科及以上，以作品集为主",
      major: "视觉传达/广告/数字媒体/工业设计/动画/影视",
      certs: "无硬性证书要求",
      skills: "PS/AI/Figma/C4D/PR/AE、手绘/3D、创意提案",
      english: "4A 与外资公司要求英文提案",
      writtenTest: "无统一笔试：以作品集+面试为主",
      interviews: "约2轮：作品面 + 业务面",
      salary: "约100-300元/天",
      housing: "不包住宿",
      retention: "实习转正/项目续签"
    },
    "公共/研究": {
      degree: "本科及以上，研究岗硕士优先",
      major: "社会学/政治学/经济学/公共管理/国际关系/统计学",
      certs: "无硬性证书要求",
      skills: "文献研究、问卷设计、访谈、Excel/Stata/R、报告写作",
      english: "CET-6；国际组织要求流利英语",
      writtenTest: "部分岗位有研究能力测试/英文写作",
      interviews: "约2轮：业务面 + HR 面",
      salary: "约80-200元/天，国际组织/智库偏高",
      housing: "不包住宿",
      retention: "项目制/校招，部分可转正"
    },
    "农林/食品": {
      degree: "本科及以上，研发/技术岗硕士优先",
      major: "农学/食品科学/动物医学/生物/园艺/水产",
      certs: "无硬性，执业兽医/食品检验等资格加分",
      skills: "实验操作、田间/生产管理、质量控制、数据分析",
      english: "CET-4 起，研发岗需阅读英文文献",
      writtenTest: "部分岗位有专业笔试/测评",
      interviews: "约2轮：专业面 + HR 面",
      salary: "约120-250元/天",
      housing: "部分基地提供宿舍/餐补",
      retention: "实习转正/校招，生产基地以校招为主"
    },
    "建筑/土木/规划": {
      degree: "本科及以上，设计院与规划院偏好硕士",
      major: "建筑学/土木工程/城市规划/风景园林/工程管理",
      certs: "注册建筑/结构/规划等基础考试通过者加分",
      skills: "CAD/Revit/SketchUp/GIS、结构计算、施工图、项目协调",
      english: "CET-4 起，涉外项目要求 CET-6",
      writtenTest: "部分有快题/专业笔试",
      interviews: "约2轮：专业面 + HR 面",
      salary: "约120-300元/天",
      housing: "项目现场提供宿舍/餐补",
      retention: "实习转正/校招，设计院多通过实习考察"
    },
    "体育/赛事": {
      degree: "本科及以上，赛事/俱乐部岗专业不限",
      major: "体育教育/运动训练/体育管理/新闻/市场营销",
      certs: "教练证/裁判证/救生证等加分",
      skills: "训练指导、赛事执行、内容运营、数据分析",
      english: "CET-4 起，国际赛事岗位要求英语",
      writtenTest: "部分岗位有体能/专业测试",
      interviews: "约2轮：业务面 + HR 面",
      salary: "约100-250元/天",
      housing: "赛事期包食宿，俱乐部以基地安排为主",
      retention: "项目制/实习转正，赛事公司以项目续签为主"
    },
    "旅游/酒店/会展": {
      degree: "本科及以上，酒店与景区岗位可接受专科",
      major: "旅游管理/酒店管理/会展经济/市场营销/外语",
      certs: "导游证/酒店类证书加分",
      skills: "客户服务、运营排班、英语口语、活动执行",
      english: "CET-4 起，涉外酒店与入境游要求流利口语",
      writtenTest: "部分岗位有测评/情景测试",
      interviews: "约2轮：业务面 + HR 面",
      salary: "约100-250元/天",
      housing: "酒店岗位多包食宿，景区岗位以宿舍为主",
      retention: "实习转正/管培生，酒店以留用为主"
    }
  };

  function applyDefaults(c) {
    var k;
    if (c.category === "小而美公司") {
      var d = SB_DEFAULTS[c.subcategory];
      if (d) { for (k in d) { if (!c[k]) c[k] = d[k]; } }
      if (!c.source) c.source = SB_SOURCE;
      return;
    }
    // 原有 7 个分类里的扩充分类：按主分类兜底（已有精心整理的条目字段齐全，不会被覆盖）
    var e = EXTRA_DEFAULTS[c.category];
    if (e) {
      for (k in e) { if (!c[k]) c[k] = e[k]; }
      if (!c.source) c.source = EXTRA_SOURCE;
    }
    // 新增的理工/人文/社科等分类：同样按主分类兜底
    var d2 = DISC_DEFAULTS[c.category];
    if (d2) {
      for (k in d2) { if (!c[k]) c[k] = d2[k]; }
      if (!c.source) c.source = DISC_SOURCE;
    }
  }
  // 卡片/详情里那行「主营 · 适合投递 · 体量」
  function sbLine(c) {
    var parts = [];
    if (c.biz) parts.push("主营：" + esc(c.biz));
    if (c.jobs) parts.push("适合投递：" + esc(c.jobs));
    if (c.scale) parts.push("体量：≈" + esc(c.scale));
    if (c.note) parts.push("备注：" + esc(c.note));
    return parts.join("　·　");
  }

  /* ---------- 学科标签：先选学科，再叠加行业/城市 ----------
     新增的理工/人文/社科/法学/艺术/教育/医药机构在数据里显式带 disciplines；
     原有 1064 家金融/经管机构没有这个字段，按主营、专业与技能自动归类，
     详情里会注明「自动归类，仅供参考」，不把推断写成官方要求。 */
  var DISC_META = [
    { key: "经管", hint: "金融 / 会计 / 经济 / 管理" },
    { key: "理工", hint: "计算机 / 电子 / 机械 / 数理 / 材料" },
    { key: "人文", hint: "新闻 / 中文 / 外语 / 历史 / 哲学" },
    { key: "社科", hint: "社会 / 公共管理 / 心理 / 国际关系" },
    { key: "法学", hint: "法学 / 法务 / 合规" },
    { key: "艺术", hint: "设计 / 影视 / 动画 / 广告" },
    { key: "教育", hint: "教育 / 师范 / 教研" },
    { key: "医药", hint: "医学 / 药学 / 生物 / 护理" },
    { key: "农学", hint: "农学 / 食品 / 动物医学 / 水产 / 园艺" },
    { key: "建筑", hint: "建筑 / 土木 / 城市规划 / 风景园林" },
    { key: "体育", hint: "体育教育 / 运动训练 / 体育管理 / 电竞" },
    { key: "旅游", hint: "旅游管理 / 酒店管理 / 会展 / 文旅" }
  ];
  function inferDisciplines(c) {
    var t = [c.category, c.subcategory, c.major, c.skills, c.biz, c.jobs, c.note, (c.tags || []).join(" ")].join(" ");
    var out = [];
    function add(d) { if (out.indexOf(d) < 0) out.push(d); }
    add("经管");
    if (c.category === "大厂/金融科技" || /计算机|软件|电子|通信|自动化|数学|统计|物理|数据|算法|工程|技术|量化/.test(t)) add("理工");
    if (/法律|法务|法学|合规/.test(t)) add("法学");
    if (/医学|医药|药学|生物|临床|护理|医疗器械/.test(t)) add("医药");
    if (/新闻|传媒|传播|中文|文案|编辑|新媒体|出版|广告|品牌/.test(t)) add("人文");
    if (/社会|公共管理|政治|心理|国际关系|公益/.test(t)) add("社科");
    // 「设计」单字会把芯片设计/电路设计误判成艺术类，只认视觉/工业/交互等具体方向
    if (/视觉设计|交互设计|工业设计|产品设计|UI|UX|美术|动画|影视|摄影|音乐|艺术|服装设计|环境设计|游戏美术|广告创意/.test(t)) add("艺术");
    if (/教育|培训|教师|教研|师范/.test(t)) add("教育");
    return out;
  }
  function inDisc(c, d) { return (c.disciplines || []).indexOf(d) >= 0; }
  // 筛选口径：非经管学科只认「明确对口」（新增机构或人工补标），
  // 不把「理工科复合背景加分」这类经管岗位的通用描述算成理工岗位。
  function inDiscFilter(c, d) {
    return inDisc(c, d) && (d === "经管" || !c.discInferred);
  }
  function discLabels(c) {
    return (c.disciplines || []).map(function (d) {
      return d + (c.discInferred && d !== "经管" ? "(加分)" : "");
    });
  }

  /* ---------- 细分方向：选中一个学科后，再按方向收窄 ---------- */
  var SUB_META = {
    "经管": [
      { key: "金融", test: /金融|证券|基金|银行|保险|信托|资管|投行|PE|VC|租赁|消费金融|理财/ },
      { key: "会计/审计", test: /会计|审计|四大|税务|财会|评估/ },
      { key: "经济/贸易", test: /经济|贸易|国际商务|商务|外贸|进出口/ },
      { key: "管理/咨询", test: /管理|咨询|战略|人力|运营|市场/ },
      { key: "物流/供应链", test: /物流|供应链|快递|航运|港口|仓储/ },
      { key: "电子商务", test: /电商|电子商务|零售|平台/ }
    ],
    "理工": [
      { key: "人工智能/算法", test: /人工智能|算法|机器学习|深度学习|大模型|计算机视觉|语音|数据科学|智能驾驶|自动驾驶/ },
      { key: "计算机/软件", test: /计算机|软件|互联网|开发|程序|SaaS|IT|信息技术|云/ },
      { key: "芯片/半导体", test: /芯片|半导体|集成电路|微电子|晶圆|光刻|封测|显示面板|面板|存储|传感器|元器件|光电/ },
      { key: "新能源/电气", test: /新能源|电池|光伏|储能|电力|电气|风电|汽车|充电/ },
      { key: "机械/制造", test: /机械|制造|自动化|机器人|装备|工业|材料|工艺/ },
      { key: "环境/双碳", test: /环境|环保|双碳|碳中和|水务|节能|减排/ }
    ],
    "医药": [
      { key: "临床医学", test: /临床|医院|眼科|口腔|肿瘤|脑科|医疗服务/ },
      { key: "药学/制药", test: /药|制药|CDMO|CRO|原料药|中药|生物药/ },
      { key: "护理/康复", test: /护理|康复|视光|体检|健康管理/ },
      { key: "公共卫生", test: /公共卫生|疾控|流行病|卫生/ },
      { key: "医疗器械", test: /器械|影像|IVD|诊断|设备|生物医学工程/ }
    ],
    "人文": [
      { key: "新闻/传播", test: /新闻|媒体|报|通讯社|广电|新媒体|传播|记者/ },
      { key: "出版/编辑", test: /出版|图书|书店|杂志|编辑|版权/ },
      { key: "外语/翻译", test: /外语|翻译|英语|语言|国际传播/ },
      { key: "影视/文化", test: /影视|电影|剧集|演艺|文化|综艺|戏剧/ }
    ],
    "社科": [
      { key: "心理学", test: /心理/ },
      { key: "社会工作", test: /社会|公益|NGO|基金会|救助|慈善/ },
      { key: "公共管理", test: /公共管理|公共政策|政府|智库|政策|治理/ },
      { key: "国际关系", test: /国际关系|外交|国际组织|国际问题|全球治理/ }
    ],
    "法学": [
      { key: "律所", test: /律所|事务所/ },
      { key: "企业法务", test: /法务|合规|风控/ },
      { key: "知识产权", test: /知识产权|专利|商标|版权/ },
      { key: "争议解决", test: /争议|诉讼|仲裁|刑事|行政争议/ }
    ],
    "教育": [
      { key: "K12/素养", test: /K12|中小学|辅导|素养|少儿|个性化/ },
      { key: "语言培训", test: /语言|英语|雅思|托福|语培|小语种/ },
      { key: "留学", test: /留学|国际教育|国际课程/ },
      { key: "职业教育", test: /职业|IT 职业|公考|财会培训|技能|民办高校|高等教育/ },
      { key: "教育出版", test: /教育出版|出版|教辅|教材|教育媒体/ }
    ],
    "艺术": [
      { key: "游戏", test: /游戏|电竞/ },
      { key: "动画/影视", test: /动画|影视|电影|剧集|特效|后期/ },
      { key: "设计", test: /设计|视觉|工业设计|室内|建筑|品牌设计/ },
      { key: "广告/公关", test: /广告|公关|创意|媒介|营销/ },
      { key: "服装/时尚", test: /服装|时尚|服饰|鞋服/ }
    ],
    "农学": [
      { key: "种业", test: /种业|种子|育种/ },
      { key: "养殖/动保", test: /养殖|动物|兽医|饲料|动保|疫苗/ },
      { key: "食品", test: /食品|烘焙|休闲食品|肉制品|速冻|饮料/ },
      { key: "农业服务/农资", test: /农业|农资|农药|化肥|植保|农垦/ },
      { key: "水产", test: /水产|渔业|海洋牧场|远洋/ }
    ],
    "建筑": [
      { key: "建筑设计", test: /建筑设计|设计院|建筑设计院/ },
      { key: "城市规划", test: /规划|城市设计/ },
      { key: "施工/工程", test: /施工|工程|建设|隧道|桥梁|市政/ },
      { key: "地产/园区", test: /地产|房地产|园区|开发|置业/ },
      { key: "装饰/室内", test: /装饰|室内|家装|软装/ }
    ],
    "体育": [
      { key: "体育用品", test: /体育用品|运动鞋服|户外|运动服饰/ },
      { key: "健身", test: /健身|运动空间|健康/ },
      { key: "赛事/场馆", test: /赛事|场馆|体育产业|体育营销|体育服务/ },
      { key: "俱乐部", test: /俱乐部/ },
      { key: "电竞", test: /电竞/ },
      { key: "体育媒体", test: /体育媒体|体育社区|体育内容/ }
    ],
    "旅游": [
      { key: "OTA/平台", test: /在线旅游|旅行社|旅游服务|旅游集团/ },
      { key: "酒店", test: /酒店|度假/ },
      { key: "航空", test: /航空/ },
      { key: "景区/文旅", test: /景区|文旅|主题乐园|度假区|古镇/ },
      { key: "会展", test: /会展|会议|展览/ }
    ]
  };
  function inferSubdirs(c) {
    var text = [c.name, c.category, c.subcategory, c.biz, c.jobs, c.major, (c.tags || []).join(" ")].join(" ");
    var out = [];
    (c.disciplines || []).forEach(function (d) {
      (SUB_META[d] || []).forEach(function (s) {
        if (s.test.test(text) && out.indexOf(s.key) < 0) out.push(s.key);
      });
    });
    return out;
  }
  function inSub(c, s) { return (c.subdirs || []).indexOf(s) >= 0; }
  function activeDisc() { return filters.disc.length === 1 ? filters.disc[0] : ""; }

  /* ---------- 筛选 ---------- */
  var filters = { q: "", cats: [], disc: [], sub: "", city: "", batch: "", degree: "", test: "", hz: "", status: "" };
  function summerOnlyEnabled() {
    var cb = $("#seasonOnly");
    return activeSeason === "summer" && (!cb || cb.checked);
  }
  // 一家公司可以在多个分类里出现：category 是主分类，tags 是附加分类
  // （例如宁波银行主分类是「银行/保险/信托」，同时挂了 tag「小而美公司」）
  function inCat(c, cat) {
    if (c.category === cat) return true;
    return (c.tags || []).indexOf(cat) >= 0;
  }
  function isBachelorOk(c) {
    return /本科可投|本科即可|本科在读可投|本科生可投|学历不限|不限学历|本科及以上|本科为主|对本科/.test(String(c.degree || ""));
  }
  function isMasterOnly(c) {
    return !isBachelorOk(c) && /硕士|研究生/.test(String(c.degree || ""));
  }
  function hasTest(c) {
    var t = String(c.writtenTest || "").trim();
    if (!t) return null;
    if (/^无|不需要|无需|不设/.test(t)) return false;
    return true;
  }
  // skip 用于「分面计数」：统计某组 chip 的家数时，跳过它自己这一维，
  // 否则选中「理工」后其他学科都会变成 0，用户没法看出还能叠加什么。
  function skipDim(skip, k) { return skip === k || (skip && skip.indexOf && skip.indexOf(k) >= 0); }
  function matchCompany(c, skip) {
    // 注意：这里不需要算状态。以前有一句 `var st = companyStatus(c)` 算完却没用，
    // 等于每敲一个字就白算 1064 次日期解析，已删除。
    if (summerOnlyEnabled() && !summerBatches(c).length) return false;
    if (!skipDim(skip, "q") && filters.q) {
      // 搜索用的「大字符串」按公司缓存一次。原来每敲一个字都要给 1064 家公司
      // 重新拼接 10 个字段再转小写（每次约 1MB 字符串分配），是输入卡顿的主因之一。
      if (haystack(c).indexOf(filters.qLower) < 0) return false;
    }
    if (!skipDim(skip, "cats") && filters.cats.length) {
      var hit = false;
      for (var i = 0; i < filters.cats.length; i++) { if (inCat(c, filters.cats[i])) { hit = true; break; } }
      if (!hit) return false;
    }
    if (!skipDim(skip, "disc") && filters.disc.length) {
      var hitD = false;
      for (var j = 0; j < filters.disc.length; j++) { if (inDiscFilter(c, filters.disc[j])) { hitD = true; break; } }
      if (!hitD) return false;
    }
    if (!skipDim(skip, "sub") && filters.sub && !inSub(c, filters.sub)) return false;
    if (filters.city && (c.cities || []).indexOf(filters.city) < 0) return false;
    if (filters.batch) {
      var has = seasonBatches(c).some(function (b) { return b.type && b.type.indexOf(filters.batch) >= 0; });
      if (!has) return false;
    }
    if (filters.degree === "bachelor-ok" && !isBachelorOk(c)) return false;
    if (filters.degree === "master" && !isMasterOnly(c)) return false;
    if (filters.test === "yes" && hasTest(c) !== true) return false;
    if (filters.test === "no" && hasTest(c) !== false) return false;
    if (filters.hz === "hz" && (c.cities || []).indexOf("杭州") < 0) return false;
    if (filters.status) {
      if (filters.status === "fav") { if (!isFav(c.id)) return false; }
      else {
        var pg = progress[c.id] ? progress[c.id].stage : "none";
        if (filters.status === "none" && pg !== "none") return false;
        if (filters.status !== "none" && pg !== filters.status) return false;
      }
    }
    return true;
  }
  // 学科 → 主行业目录：筛选时先让「专门做这一行」的机构排在前面，
  // 再排大型企业的法务/品牌/内容等职能岗，避免法学第一屏全是综合央企。
  var DISC_CAT = {
    "理工": ["互联网/科技", "智能制造/新能源", "医药健康"],
    "人文": ["传媒/文化"],
    "社科": ["公共/研究"],
    "法学": ["律所/法务"],
    "艺术": ["设计/广告/艺术"],
    "教育": ["教育培训"],
    "医药": ["医药健康"],
    "农学": ["农林/食品"],
    "建筑": ["建筑/土木/规划"],
    "体育": ["体育/赛事"],
    "旅游": ["旅游/酒店/会展"]
  };
  function primaryDiscRank(c) {
    var want = [];
    filters.disc.forEach(function (d) { if (DISC_CAT[d]) want = want.concat(DISC_CAT[d]); });
    if (!want.length) return 0;
    if (want.indexOf(c.category) >= 0) return 3;   // 主行业就是这一行，最优先
    if ((c.tags || []).some(function (t) { return want.indexOf(t) >= 0; })) return 2; // 附加归类
    return 1;                                      // 仅学科标签（企业职能岗）
  }
  /* 排序键先算一遍再排：避免每次比较都查收藏/状态（3523 家排序曾占降速设备的 0.7s）。
     Intl.Collator 复用同一个实例，比每次 localeCompare 现造 collator 快很多。 */
  var ZH_COLLATOR = (typeof Intl !== "undefined" && Intl.Collator) ? new Intl.Collator("zh") : null;
  function sortCompaniesList(list) {
    var order = { opening: 0, rolling: 1, soon: 2, unknown: 3, closed: 4 };
    var useDisc = filters.disc.length > 0;
    var deco = new Array(list.length);
    for (var i = 0; i < list.length; i++) {
      var c = list[i], st = statusOf(c);
      deco[i] = {
        c: c,
        fav: isFav(c.id) ? 0 : 1,
        pa: useDisc ? primaryDiscRank(c) : 0,
        sa: useDisc ? (c.discInferred ? 0 : 1) : 0,
        o: order[st.state],
        d: st.days
      };
    }
    deco.sort(function (A, B) {
      if (A.fav !== B.fav) return A.fav - B.fav;
      if (useDisc) {
        if (A.pa !== B.pa) return B.pa - A.pa;
        if (A.sa !== B.sa) return A.sa - B.sa;
      }
      if (A.o !== B.o) return A.o - B.o;
      if (A.o === 2 && B.o === 2 && A.d !== B.d) return A.d - B.d;
      return ZH_COLLATOR ? ZH_COLLATOR.compare(A.c.name, B.c.name)
        : (A.c.name < B.c.name ? -1 : A.c.name > B.c.name ? 1 : 0);
    });
    for (var j = 0; j < list.length; j++) list[j] = deco[j].c;
    return list;
  }

  /* ---------- 「来源」标记 ----------
     这个字段原本只显示「可信度低」，但那个「低」其实只说明一件事：
     该公司的网申时间不是从官方公告抄来的，而是按同类机构往年的规律推算。
     机构名、城市、主营、投递入口这些反而是靠谱的（还有 400+ 家官网是程序实测过的）。
     一条笼统的「可信度低」把两件事混在一起，既吓人又没信息量，所以拆开写清楚。 */
  var CONF_LABEL = { "高": "来源：官方公告", "中": "来源：公开报道", "低": "来源：规律推算" };
  var CONF_TITLE = {
    "高": "网申时间与用人要求来自该单位官方公告/招生简章",
    "中": "网申时间与用人要求来自公开报道或官方招聘页，非逐家官方公告",
    "低": "该公司不单独发公告，时间按同类机构往年规律推算；用人要求为同类机构通用规律"
  };
  // 实测日期从数据里读（build-data 从 tools/links.json 的 verifiedAt 带进来），不再写死
  function verifiedTitle() {
    return "官网链接由程序实测可访问（HTTP 200 且页面出现公司名）" +
      (DATA.verifiedAt ? "，实测日期 " + DATA.verifiedAt : "");
  }

  /* ---------- 渲染：公司库 ---------- */
  var CAT_ORDER = ["券商/投行", "基金/资管/PE·VC", "银行/保险/信托", "四大/咨询", "大厂/金融科技", "上市公司", "央国企", "小而美公司",
    "互联网/科技", "智能制造/新能源", "传媒/文化", "律所/法务", "教育培训", "医药健康", "设计/广告/艺术", "公共/研究",
    "农林/食品", "建筑/土木/规划", "体育/赛事", "旅游/酒店/会展"];
  function allCategories() {
    var cats = [];
    DATA.companies.forEach(function (c) {
      if (cats.indexOf(c.category) < 0) cats.push(c.category);
      (c.tags || []).forEach(function (t) { if (cats.indexOf(t) < 0) cats.push(t); });
    });
    return cats.sort(function (a, b) {
      var ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  function renderCategories() {
    var cats = allCategories();
    var categoryCompanies = activeSeason === "summer"
      ? DATA.companies.filter(function (c) { return summerBatches(c).length > 0; })
      : DATA.companies;
    // 分类条做成「目录」的样子：序号 + 名称 + 家数，比一排纯文字 chip 更好扫读
    $("#categoryFilters").innerHTML = cats.map(function (cat, i) {
      // 记住已选中的分类：分类条重建时要还原高亮，否则 UI 与 filters.cats 会不一致
      var on = filters.cats.indexOf(cat) >= 0 ? " active" : "";
      var n = 0;
      for (var k = 0; k < categoryCompanies.length; k++) {
        if (inCat(categoryCompanies[k], cat) && matchCompany(categoryCompanies[k], ["cats", "q"])) n++;
      }
      return '<button class="chip' + on + '" data-cat="' + esc(cat) + '">' +
        "<i>" + (i + 1 < 10 ? "0" : "") + (i + 1) + "</i>" +
        esc(cat) + "<b>" + n + "</b></button>";
    }).join("");
    // 城市下拉 = 高频真实城市 + 固定重点城市（含嘉兴），按岗位数排序
    var cityCount = {};
    categoryCompanies.forEach(function (c) {
      (c.cities || []).forEach(function (ct) {
        if (/全国|多地|以官网|以岗位|城市$/.test(ct)) return;
        cityCount[ct] = (cityCount[ct] || 0) + 1;
      });
    });
    ["杭州", "嘉兴"].forEach(function (ct) { cityCount[ct] = (cityCount[ct] || 0) + 1; });
    var cityList = Object.keys(cityCount).sort(function (a, b) {
      if (a === "杭州") return -1; if (b === "杭州") return 1;
      if (a === "嘉兴") return -1; if (b === "嘉兴") return 1;
      return cityCount[b] - cityCount[a];
    }).slice(0, 22);
    $("#cityFilter").innerHTML = '<option value="">全部城市</option>' + cityList.map(function (ct) {
      return '<option value="' + esc(ct) + '">' + esc(ct) + (cityCount[ct] > 1 ? " (" + cityCount[ct] + ")" : "") + "</option>";
    }).join("");
    $("#timelineCategory").innerHTML = '<option value="">全部行业</option>' + cats.map(function (cat) {
      return '<option value="' + esc(cat) + '">' + esc(cat) + "</option>";
    }).join("");
  }

  function discBase() {
    return activeSeason === "summer"
      ? DATA.companies.filter(function (c) { return summerBatches(c).length > 0; })
      : DATA.companies;
  }

  function renderDisciplines() {
    var box = $("#disciplineFilters");
    if (!box) return;
    var base = discBase();
    var allN = base.filter(function (c) { return matchCompany(c, ["disc", "q"]); }).length;
    var html = '<button class="chip' + (filters.disc.length ? "" : " active") + '" data-disc="">全部<b>' + allN + "</b></button>";
    DISC_META.forEach(function (d) {
      var n = base.filter(function (c) { return inDiscFilter(c, d.key) && matchCompany(c, ["disc", "q"]); }).length;
      var on = filters.disc.indexOf(d.key) >= 0 ? " active" : "";
      html += '<button class="chip' + on + '" data-disc="' + esc(d.key) + '" title="' + esc(d.hint + (d.key === "经管" ? "" : "；只看明确对口机构")) + '">' +
        esc(d.key) + "<b>" + n + "</b></button>";
    });
    box.innerHTML = html;

    // 时间轴的学科下拉与这里共用一份配置
    var tw = $("#timelineDiscipline");
    if (tw) {
      var cur = tw.value;
      tw.innerHTML = '<option value="">全部学科</option>' + DISC_META.map(function (d) {
        return '<option value="' + esc(d.key) + '">' + esc(d.key) + "</option>";
      }).join("");
      tw.value = cur || "";
    }
  }

  function renderSubDirs() {
    var panel = $("#subPanel"), box = $("#subFilters");
    if (!panel || !box) return;
    var d = activeDisc();
    if (!d || !SUB_META[d]) {
      panel.hidden = true;
      box.innerHTML = "";
      filters.sub = "";
      return;
    }
    if (filters.sub && !SUB_META[d].some(function (s) { return s.key === filters.sub; })) filters.sub = "";
    panel.hidden = false;
    var base = discBase();
    var allN = base.filter(function (c) { return matchCompany(c, ["sub", "q"]); }).length;
    var html = '<button class="chip' + (filters.sub ? "" : " active") + '" data-sub="">全部方向<b>' + allN + "</b></button>";
    SUB_META[d].forEach(function (s) {
      var n = base.filter(function (c) { return inSub(c, s.key) && matchCompany(c, ["sub", "q"]); }).length;
      var on = filters.sub === s.key ? " active" : "";
      html += '<button class="chip' + on + '" data-sub="' + esc(s.key) + '">' + esc(s.key) + "<b>" + n + "</b></button>";
    });
    box.innerHTML = html;
  }

  // 只改 chip 上的家数，不重建 DOM，避免点击时闪烁
  function updateFacetCounts() {
    var base = discBase();
    $$("#categoryFilters .chip").forEach(function (b) {
      var cat = b.dataset.cat;
      var n = base.filter(function (c) { return inCat(c, cat) && matchCompany(c, ["cats", "q"]); }).length;
      var el = b.querySelector("b");
      if (el) el.textContent = n;
    });
    $$("#disciplineFilters .chip").forEach(function (b) {
      var d = b.dataset.disc;
      var n = base.filter(function (c) { return (!d || inDiscFilter(c, d)) && matchCompany(c, ["disc", "q"]); }).length;
      var el = b.querySelector("b");
      if (el) el.textContent = n;
    });
    $$("#subFilters .chip").forEach(function (b) {
      var s = b.dataset.sub;
      var n = base.filter(function (c) { return (!s || inSub(c, s)) && matchCompany(c, ["sub", "q"]); }).length;
      var el = b.querySelector("b");
      if (el) el.textContent = n;
    });
  }

  function batchLine(b) {
    var win;
    if (isRolling(b.open)) win = "全年滚动 · 招满即止";
    else win = '<span class="win">' + esc(b.open || "?") + " ~ " + esc(b.close || "招满即止") + "</span>";
    return '<div class="batch-line"><b>' + esc(b.type) + "</b>：" + win + (b.note ? ' <span class="note">(' + esc(b.note) + ")</span>" : "") + "</div>";
  }
  function batchesHTML(c) {
    var batches = displayBatches(c);
    if (!batches.length && activeSeason === "summer") return '<div class="batch-line batch-missing">暂未收录暑期实习批次</div>';
    return batches.map(batchLine).join("");
  }

  /* 单张卡片的 HTML。抽出来是为了能在渐进渲染里分批调用。 */
  function cardHTML(c) {
    var st = statusOf(c);
    var pg = progress[c.id] || { stage: "none" };
    var meta = [];
    if (c.cities && c.cities.length) meta.push("📍 " + esc(c.cities.join(" / ")));
    if (c.disciplines && c.disciplines.length) meta.push("🎯 学科：" + esc(discLabels(c).join(" / ")));
    if (c.degree) meta.push("🎓 " + esc(c.degree));
    if (c.salary) meta.push("💰 " + esc(c.salary));
    if (c.housing && /包|提供|住宿|餐/.test(c.housing)) meta.push("🏠 " + esc(c.housing));
    if (c.writtenTest) meta.push("✍️ 笔试: " + esc(c.writtenTest));
    var conf = c.confidence
      ? '<span class="tag conf-' + esc(c.confidence) + '" title="' + esc(CONF_TITLE[c.confidence] || "") + '">' +
        esc(CONF_LABEL[c.confidence] || ("来源：" + c.confidence)) + "</span>"
      : "";
    var verified = c.linkVerified ? '<span class="tag verified" title="' + esc(verifiedTitle()) + '">✓ 官网已实测</span>' : "";
    // 每日自动巡检的结果（tools/ci-check-links.js 生成 js/link-status.json）：
    // 同一条官网连续 3 天连不上才提示，避免把「对方限制了程序访问」误报成失效。
    var ls = LINK_STATUS && LINK_STATUS.entries ? LINK_STATUS.entries[c.id] : null;
    var deadTag = (ls && ls.s === "bad")
      ? '<span class="tag dead" title="自动巡检已连续 ' + (Number(ls.f) || 0) + ' 天连不上该官网（首次发现 ' + esc(ls.first) +
        '）。可能已失效，也可能只是对方限制了程序访问——点「搜官方入口」能立刻交叉核对。">⚠️ 链接可能失效</span>'
      : "";
    var extra = sbLine(c);
    return '<div class="company-card ' + cardBorderClass(st) + '" id="card-' + esc(c.id) + '">' +
      '<div class="card-head"><div class="card-title">' +
        "<h3>" + esc(c.name) + "</h3>" +
        '<span class="tag cat">' + esc(c.category) + " · " + esc(c.subcategory || "") + "</span>" +
        (c.category !== "小而美公司" && (c.tags || []).indexOf("小而美公司") >= 0
          ? '<span class="tag sb">小而美公司</span>' : "") + verified + conf + deadTag +
      "</div>" +
      '<span class="status-pill ' + statusClass(st) + '">' + statusLabel(st) + "</span></div>" +
      '<div class="card-batches">' + batchesHTML(c) + "</div>" +
      '<div class="card-meta">' + meta.join("") + "</div>" +
      (extra ? '<div class="card-extra">' + extra + "</div>" : "") +
      '<div class="card-actions">' +
        '<button class="btn-star' + (isFav(c.id) ? " on" : "") + '" data-fav="' + esc(c.id) + '" title="' + (isFav(c.id) ? "取消收藏" : "收藏置顶") + '">★</button>' +
        '<button class="btn" data-detail="' + esc(c.id) + '">详情 / 要求</button>' +
        (c.applyLink ? '<a class="btn apply" href="' + esc(c.applyLink) + '" target="_blank" rel="noopener">官网网申 ↗</a>' : "") +
        '<a class="btn secondary" href="https://www.bing.com/search?q=' + encodeURIComponent(c.name + " 实习生招聘 官方网申") + '" target="_blank" rel="noopener" title="打不开官网链接时，用必应搜该公司官方招聘入口">🔍 搜官方入口</a>' +
        '<span class="progress-mini" data-company="' + esc(c.id) + '">' +
          STAGES.map(function (s) {
            return '<button data-stage="' + s.key + '" class="' + (pg.stage === s.key ? "on " + (s.key === "offer" ? "done" : s.key === "drop" ? "drop" : "") : "") + '">' + s.label + "</button>";
          }).join("") +
        "</span>" +
      "</div></div>";
  }

  /* ---------- 筛选条件 <-> 网址（#hash）----------
     让「杭州 + 银行 + 寒假实习」这种筛选结果可以直接把链接发给同学，
     刷新 / 前进后退也不丢筛选。用 hash 而不是查询参数：不发额外请求，静态托管下最稳。 */
  function filtersToHash() {
    var p = [];
    if (filters.q) p.push("q=" + encodeURIComponent(filters.q));
    if (filters.cats.length) p.push("cats=" + encodeURIComponent(filters.cats.join("|")));
    if (filters.disc.length) p.push("disc=" + encodeURIComponent(filters.disc.join("|")));
    if (filters.sub) p.push("sub=" + encodeURIComponent(filters.sub));
    ["city", "batch", "degree", "test", "hz", "status"].forEach(function (k) {
      if (filters[k]) p.push(k + "=" + encodeURIComponent(filters[k]));
    });
    return p.length ? "#" + p.join("&") : "";
  }
  function writeHash() {
    var h = filtersToHash();
    if (location.hash !== h) {
      try { history.replaceState(null, "", location.pathname + location.search + h); } catch (e) { /* file:// 等环境忽略 */ }
    }
  }
  function hashToFilters() {
    var h = (location.hash || "").slice(1);
    if (!h) return false;
    var f = { q: "", cats: [], disc: [], sub: "", city: "", batch: "", degree: "", test: "", hz: "", status: "" };
    var any = false;
    h.split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i < 0) return;
      var k = kv.slice(0, i), v;
      try { v = decodeURIComponent(kv.slice(i + 1)); } catch (e) { v = kv.slice(i + 1); }
      if (k === "q" && v) { f.q = v; any = true; }
      else if (k === "cats" && v) { f.cats = v.split("|"); any = true; }
      else if (k === "disc" && v) { f.disc = v.split("|"); any = true; }
      else if (k in f && v) { f[k] = v; any = true; }
    });
    if (!any) return false;
    filters = f;
    return true;
  }

  /* ---------- 列表渲染（滚动分页）----------
     实习全量 3523 张卡 ≈ 9 万个 DOM 节点，一次性画满会把 WebView 拖到卡死。
     现在首屏只画 60 张，滚动到底部附近再追加下一批，DOM 规模跟着用户行为增长。 */
  var PAGE = 60;
  var listFillChecked = false;

  function ensureListMore(box) {
    var el = document.getElementById("listMore");
    if (!el) {
      el = document.createElement("div");
      el.id = "listMore"; el.className = "list-more";
      box.parentNode.insertBefore(el, box.nextSibling);
    }
    return el;
  }
  function updateListMore(box) {
    var el = ensureListMore(box);
    var total = box._list ? box._list.length : 0;
    var shown = box._shown || 0;
    el.textContent = !total ? "" : (shown < total
      ? "已显示 " + shown + " / 共 " + total + " 家 · 继续向下滚动加载"
      : "已显示全部 " + total + " 家");
  }
  function appendMore() {
    var box = $("#companyList");
    if (!box || !box._list || box._shown >= box._list.length) return;
    var next = Math.min(box._shown + PAGE, box._list.length);
    box.insertAdjacentHTML("beforeend", box._list.slice(box._shown, next).map(cardHTML).join(""));
    box._shown = next;
    updateListMore(box);
  }
  function maybeLoadMore() {
    var box = $("#companyList");
    if (!box || !box._list || box._shown >= box._list.length) return;
    var r = box.getBoundingClientRect();
    if (r.bottom - window.innerHeight < 600) appendMore();
  }

  function renderList() {
    filters.qLower = (filters.q || "").toLowerCase();   // 只转一次，别在每个公司上重复转
    writeHash();
    // 折叠按钮上的「已选 N 项」提示（手机端可见）
    var ft = $("#filterToggle");
    if (ft) {
      var n = (filters.q ? 1 : 0) + filters.cats.length + filters.disc.length + (filters.sub ? 1 : 0);
      ["city", "batch", "degree", "test", "hz", "status"].forEach(function (k) { if (filters[k]) n++; });
      var open = $("#filterPanel") && $("#filterPanel").classList.contains("open");
      ft.textContent = (open ? "收起分类与筛选 ▴" : "展开分类与筛选 ▾") + (n ? "（已选 " + n + " 项）" : "");
    }
    var list = sortCompaniesList(DATA.companies.filter(function (c) { return matchCompany(c); }));
    var baseTotal = summerOnlyEnabled()
      ? DATA.companies.filter(function (c) { return summerBatches(c).length > 0; }).length
      : DATA.companies.length;
    var baseLabel = summerOnlyEnabled() ? "已收录暑期批 " + baseTotal + " 家" : "全库 " + baseTotal + " 家";
    var discTxt = filters.disc.length
      ? " · 学科：" + esc(filters.disc.join(" / ")) + (filters.disc.some(function (d) { return d !== "经管"; }) ? "（非经管只看明确对口）" : "")
      : "";
    var subTxt = filters.sub ? " · 方向：" + esc(filters.sub) : "";
    $("#resultCount").innerHTML = (list.length === baseTotal
      ? "共 <b>" + list.length + "</b> 家" + (summerOnlyEnabled() ? "已收录暑期批机构" : "机构")
      : "筛出 <b>" + list.length + "</b> 家 · " + baseLabel) + discTxt + subTxt +
      (window.__INTERN_REST_LOADING__ ? " · 数据补载中…" : "");
    $("#emptyState").hidden = list.length > 0;

    var box = $("#companyList");
    /* 收藏/投递进度变化会重渲同一份列表：保留已滚动加载的深度，别把用户弹回前 60 家 */
    var prevShown = box._shown || 0, prevLen = box._list ? box._list.length : 0;
    var keepDepth = prevLen === list.length && prevShown > PAGE;
    box._list = list;
    box._shown = keepDepth ? Math.min(prevShown, list.length) : Math.min(PAGE, list.length);
    box.innerHTML = list.slice(0, box._shown).map(cardHTML).join("");
    updateListMore(box);
    requestAnimationFrame(maybeLoadMore);
  }


  /* ---------- 渲染：详情弹窗 ---------- */
  function openDetail(id) {
    var c = null;
    DATA.companies.forEach(function (x) { if (x.id === id) c = x; });
    if (!c) return;
    var st = statusOf(c);
    var discText = discLabels(c).join(" / ") +
      (c.discInferred ? "（自动归类；带「加分」表示经管岗位的通用描述，非该学科专门岗位，仅供参考）" : "");
    var subText = (c.subdirs || []).slice(0, 6).join(" / ");
    function row(k, v) { return v ? "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>" : ""; }
    // 没有内容的区块直接不渲染，避免详情页出现「空标题 + 什么都不显示」
    function sec(title, body) {
      return body ? '<div class="detail-section"><h4>' + title + '</h4><dl class="detail-grid">' + body + "</dl></div>" : "";
    }
    $("#modalBody").innerHTML =
      '<button class="modal-close" id="modalClose">✕</button>' +
      "<h2>" + esc(c.name) + "</h2>" +
      '<span class="tag cat">' + esc(c.category) + " · " + esc(c.subcategory || "") + "</span> " +
      '<span class="status-pill ' + statusClass(st) + '">' + statusLabel(st) + "</span>" +
      '<div class="detail-section"><h4>📅 ' + (activeSeason === "summer" ? "暑期实习批次" : "网申批次（往年时间）") + "</h4>" +
        '<div class="card-batches">' + batchesHTML(c) + "</div></div>" +
      sec("🧭 机构信息", row("主营业务", c.biz) + row("适合投递方向", c.jobs) +
        row("规模量级", c.scale ? "≈ " + c.scale + "（按公开信息粗判，非精确人数）" : "") + row("备注", c.note)) +
      sec("🎓 用人要求", row("学历要求", c.degree) + row("专业方向", c.major) +
        row("适合学科", discText) + row("细分方向", subText) +
        row("证书", c.certs) + row("技能", c.skills) + row("英语", c.english)) +
      sec("📝 考核流程", row("笔试", c.writtenTest) + row("面试", c.interviews)) +
      sec("💰 待遇与留用", row("薪资", c.salary) + row("食宿", c.housing) + row("留用", c.retention)) +
      '<div class="detail-section"><h4>📨 投递与内推渠道</h4><dl class="detail-grid">' +
        row("官方渠道", c.referral) + (c.applyLink ? '<dt>网申链接</dt><dd><a href="' + esc(c.applyLink) + '" target="_blank" rel="noopener">' + esc(c.applyLink) + "</a></dd>" : "") +
        row("城市", (c.cities || []).join(" / ")) +
      "</dl></div>" +
      '<div class="source-note">🔎 ' + esc(c.source || "") +
        "<br>📌 <b>网申时间与用人要求</b>：" + esc(CONF_LABEL[c.confidence] || "未标注") +
        (CONF_TITLE[c.confidence] ? "　<span>（" + esc(CONF_TITLE[c.confidence]) + "）</span>" : "") +
        "<br>🔗 <b>官网链接</b>：" +
        (c.linkVerified ? "已由程序实测可访问" + (DATA.verifiedAt ? "（" + DATA.verifiedAt + "）" : "")
          : c.applyLink ? "来自公开资料整理，未逐条实测"
            : "未收录，请用卡片上的「🔍 搜官方入口」按钮查找") +
        "<br>⚠️ 以上为往年时间整理，投递前请以官方最新公告为准。</div>";
    $("#modal").hidden = false;
    $("#modalClose").onclick = closeModal;
  }
  function closeModal() { $("#modal").hidden = true; }

  /* ---------- 渲染：时间轴 ---------- */
  function timelineBounds() {
    return activeSeason === "summer"
      ? { start: new Date(2026, 7, 1), end: new Date(2027, 7, 31) }
      : { start: new Date(2026, 8, 1), end: new Date(2027, 2, 28) };
  }
  function timelinePct(d, bounds) {
    return Math.max(0, Math.min(100, ((d - bounds.start) / (bounds.end - bounds.start)) * 100));
  }
  function renderTimeline() {
    var cat = $("#timelineCategory").value;
    var discSel = $("#timelineDiscipline");
    var disc = discSel ? discSel.value : "";
    var bounds = timelineBounds();
    var list = DATA.companies.filter(function (c) {
      if (cat && !inCat(c, cat)) return false;
      if (disc && !inDiscFilter(c, disc)) return false;
      return true;
    });
    list = list.filter(function (c) { return companyWindows(c).length > 0; });
    var months = [];
    for (var m = new Date(bounds.start.getTime()); m <= bounds.end; m.setMonth(m.getMonth() + 1)) {
      months.push(m.getFullYear() + "年" + (m.getMonth() + 1) + "月");
    }
    var html = '<div class="tl-months" style="grid-template-columns:repeat(' + months.length + ',1fr)">' +
      months.map(function (x) { return "<div>" + x + "</div>"; }).join("") + "</div>";
    html += sortCompaniesList(list).map(function (c) {
      var st = statusOf(c);
      var bars = companyWindows(c).map(function (it) {
        if (it.w.rolling) {
          return '<div class="tl-bar rolling" style="left:0;width:100%" data-goto="' + esc(c.id) + '" title="' + esc(it.batch.type) + ' 全年滚动">' + esc(it.batch.type) + " · 滚动</div>";
        }
        var l = timelinePct(it.w.open, bounds), r = it.w.close ? timelinePct(it.w.close, bounds) : 100;
        if (r <= 0 || l >= 100) return "";
        var cls = st.batch && st.batch.batch === it.batch && (st.state === "opening") ? " opening" : "";
        return '<div class="tl-bar' + cls + '" style="left:' + l.toFixed(1) + "%;width:" + Math.max(3, r - l).toFixed(1) + '%" data-goto="' + esc(c.id) + '" title="' + esc(it.batch.type + " " + it.batch.open + "~" + it.batch.close) + '">' + esc(it.batch.type) + "</div>";
      }).join("");
      return '<div class="tl-row"><div class="tl-name" title="' + esc(c.name) + '">' + esc(c.name) + "<small>" + esc((c.cities || []).slice(0, 3).join("/")) + "</small></div>" +
        '<div class="tl-track">' + bars + "</div></div>";
    }).join("");
    $("#timelineWrap").innerHTML = html || '<p class="hint">暂无数据</p>';
  }

  /* ---------- 渲染：投递进度 ---------- */
  var kanbanCat = {}; // 每列的公司类型筛选
  function renderProgress() {
    var stats = { none: 0, applied: 0, written: 0, interview: 0, offer: 0, drop: 0 };
    DATA.companies.forEach(function (c) {
      stats[progress[c.id] ? progress[c.id].stage : "none"]++;
    });
    $("#progressStats").innerHTML =
      '<div class="stat-box"><b>' + DATA.companies.length + "</b><span>公司总数</span></div>" +
      '<div class="stat-box"><b>' + stats.applied + "</b><span>网申中</span></div>" +
      '<div class="stat-box"><b>' + stats.written + "</b><span>已笔试</span></div>" +
      '<div class="stat-box"><b>' + stats.interview + "</b><span>已面试</span></div>" +
      '<div class="stat-box"><b>' + stats.offer + "</b><span>已Offer</span></div>";
    var cats = [];
    DATA.companies.forEach(function (c) {
      if (cats.indexOf(c.category) < 0) cats.push(c.category);
      (c.tags || []).forEach(function (t) { if (cats.indexOf(t) < 0) cats.push(t); });
    });
    $("#kanban").innerHTML = STAGES.map(function (s) {
      var cat = kanbanCat[s.key] || "";
      var items = DATA.companies.filter(function (c) {
        if ((progress[c.id] ? progress[c.id].stage : "none") !== s.key) return false;
        if (cat && !inCat(c, cat)) return false;
        return true;
      });
      var opts = '<option value="">全部类型</option>' + cats.map(function (x) {
        return '<option value="' + esc(x) + '"' + (cat === x ? " selected" : "") + ">" + esc(x) + "</option>";
      }).join("");
      return '<div class="kanban-col" data-stage="' + s.key + '"><div class="kanban-head"><h4>' + s.label + "（" + items.length + "）</h4>" +
        '<select class="kanban-cat" data-stage="' + s.key + '">' + opts + "</select></div>" +
        (items.length ? items.map(function (c) {
          var st = statusOf(c);
          return '<div class="kanban-item" draggable="true" data-drag="' + esc(c.id) + '" data-detail="' + esc(c.id) + '">' + esc(c.name) +
            "<small>" + esc(c.category) + " · " + statusLabel(st) + "</small></div>";
        }).join("") : '<div class="kanban-empty">拖拽卡片到这里</div>') + "</div>";
    }).join("");
    bindKanban();
  }
  function bindKanban() {
    // 每列类型筛选
    $$(".kanban-cat").forEach(function (sel) {
      sel.onchange = function () {
        kanbanCat[sel.dataset.stage] = sel.value;
        try { localStorage.setItem(LS_KEY + "_kanbanCat", JSON.stringify(kanbanCat)); } catch (e) {}
        renderProgress();
      };
      sel.onclick = function (e) { e.stopPropagation(); };
    });
    // 拖拽：从一列拖到另一列即改变阶段
    var dragId = null;
    $$(".kanban-item").forEach(function (it) {
      it.addEventListener("dragstart", function () { dragId = it.dataset.drag; it.classList.add("dragging"); });
      it.addEventListener("dragend", function () { it.classList.remove("dragging"); });
      it.addEventListener("click", function () { openDetail(it.dataset.detail); });
    });
    $$(".kanban-col").forEach(function (col) {
      col.addEventListener("dragover", function (e) { e.preventDefault(); col.classList.add("drag-over"); });
      col.addEventListener("dragleave", function () { col.classList.remove("drag-over"); });
      col.addEventListener("drop", function (e) {
        e.preventDefault();
        col.classList.remove("drag-over");
        if (!dragId) return;
        var stage = col.dataset.stage;
        if (progress[dragId] && progress[dragId].stage === stage) { dragId = null; return; }
        progress[dragId] = { stage: stage, updated: new Date().toISOString() };
        if (stage === "none") delete progress[dragId];
        saveProgress(progress);
        dragId = null;
        invalidateTab("progress");
        invalidateTab("list");
      });
    });
  }

  /* ---------- 官网链接巡检结果 ----------
     link-status.json 由 tools/ci-check-links.js 每日生成（GitHub Actions），只含公司 id、
     连续失败天数和日期——没有公司名、没有 URL，所以能放进公开仓库。
     读取顺序：本地缓存 → 站点内置文件 → GitHub raw（最新）→ jsDelivr（国内可达备线）。
     远端只接受 checkedAt 更新的结果，失败就保留已有状态；这样 Action 每天更新后
     线上无需重新发布也能看到最新巡检日期。 */
  var LINK_STATUS = null;
  var LINK_CACHE_KEY = "intern_link_status_v2";
  var LINK_REMOTES = [
    "https://raw.githubusercontent.com/zcf2230/qiancheng-zhibei/main/hub/modules/intern/js/link-status.json",
    "https://cdn.jsdelivr.net/gh/zcf2230/qiancheng-zhibei@main/hub/modules/intern/js/link-status.json"
  ];
  function applyLinkStatus(j) {
    if (!j || typeof j.entries !== "object" || !j.checkedAt) return false;
    var t = Date.parse(j.checkedAt) || 0;
    var cur = LINK_STATUS ? (Date.parse(LINK_STATUS.checkedAt) || 0) : 0;
    if (t < cur) return false;                 // 不接受更旧的结果
    LINK_STATUS = j;
    try { localStorage.setItem(LINK_CACHE_KEY, JSON.stringify({ j: j, ts: Date.now() })); } catch (e) {}
    invalidateTab("list");                     // 给命中的卡片补标记
    renderStatStrip();                         // 概览条补上「上次巡检」
    return true;
  }
  function getJson(url, ms) {
    return new Promise(function (resolve, reject) {
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); reject(new Error("timeout")); }, ms);
      fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (j) { clearTimeout(timer); resolve(j); })
        .catch(function (e) { clearTimeout(timer); reject(e); });
    });
  }
  function loadLinkStatus() {
    if (typeof fetch !== "function") return;
    try {
      var cached = JSON.parse(localStorage.getItem(LINK_CACHE_KEY) || "null");
      if (cached && cached.j) applyLinkStatus(cached.j);
    } catch (e) {}
    getJson("js/link-status.json", 5000).then(applyLinkStatus).catch(function () {});
    (function next(i) {
      if (i >= LINK_REMOTES.length) return;
      getJson(LINK_REMOTES[i] + "?t=" + Date.now(), 5000)
        .then(function (j) { if (!applyLinkStatus(j)) next(i + 1); })
        .catch(function () { next(i + 1); });
    })(0);
  }

  /* ---------- 报头：数据概览条 + 新鲜度 ----------
     概览条模仿日报的「12 件大事 | 11 个来源 | …」：一眼看到规模、目录数和「有几家正在开放」。
     「正在开放」是按今天的日期实时算的（statusOf），所以这一项每天都在变。 */
  function renderStatStrip() {
    var box = $("#statStrip");
    if (!box) return;
    var all = DATA.companies;
    var cs = activeSeason === "summer"
      ? all.filter(function (c) { return summerBatches(c).length > 0; })
      : all;
    var open = 0;
    for (var i = 0; i < cs.length; i++) {
      var state = statusOf(cs[i]).state;
      if (state === "opening" || (activeSeason === "summer" && state === "rolling")) open++;
    }
    var links = 0, verified = 0;
    cs.forEach(function (c) { if (c.applyLink) links++; if (c.linkVerified) verified++; });
    function item(label, val, accent) {
      return "<span" + (accent ? ' class="accent"' : "") + "><b>" + val + "</b>" + label + "</span>";
    }
    var html;
    if (activeSeason === "summer") {
      var coverage = all.length ? Math.round(cs.length / all.length * 100) : 0;
      html = item("家已收录暑期批", cs.length) +
        item("家暑期批预计开放", open, true) +
        item("暑期数据覆盖率", coverage + "%") +
        item("家有官网直链", links) +
        item("家官网已实测", verified);
    } else {
      html = item("家机构", cs.length) +
        item("个分类", allCategories().length) +
        item("家正在开放网申", open, true) +
        item("条官网直链", links) +
        item("条官网已实测", verified);
    }
    if (LINK_STATUS && LINK_STATUS.checkedAt) {
      var d = new Date(LINK_STATUS.checkedAt);
      if (!isNaN(d.getTime())) {
        var today = new Date(); today.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
        var n = Math.round((today - d) / 86400000);
        html += item("上次链接巡检", n <= 0 ? "今天" : n + " 天前");
      }
    }
    box.innerHTML = html;
  }

  /* 数据整理距今多少天。数据是静态打包的，不会自己变新，
     所以把「几天没更新」直接写在报头上，比装作实时要诚实。 */
  function renderFreshness() {
    var el = $("#freshness");
    if (!el) return;
    var d = new Date(DATA.updatedAt);
    if (isNaN(d.getTime())) { el.hidden = true; return; }
    var today = new Date(); today.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0);
    var days = Math.round((today - d) / 86400000);
    var txt, cls = "freshness";
    if (days <= 0) txt = "今天更新";
    else if (days === 1) txt = "1 天前更新";
    else if (days < 30) txt = days + " 天前更新";
    else { txt = "已 " + days + " 天未更新 · 建议核对官网"; cls += days >= 60 ? " stale" : " warn"; }
    el.className = cls;
    el.textContent = txt;
  }

  /* ---------- 渲染：渠道与攻略 ---------- */
  function renderChannels() {
    var ch = DATA.channels || {};
    function card(title, items) {
      if (!items || !items.length) return "";
      return '<div class="chan-card"><h3>' + title + "</h3><ul>" + items.map(function (x) {
        return "<li><b>" + esc(x.org || x.name || x.type || "") + "</b> " + esc((x.channel || "").replace(/官网：?https?:\/\/\S+/g, "").trim() || x.note || "") +
          (x.url ? ' <a href="' + esc(x.url) + '" target="_blank" rel="noopener">直达官网 ↗</a>' : "") +
          (x.note && (x.org || x.name || x.type) ? "<span>" + esc(x.note) + "</span>" : "") + "</li>";
      }).join("") + "</ul></div>";
    }
    var html = "";
    if (ch.official) html += card("🏛 官方招聘公众号与官网入口（部分）", ch.official);
    if (ch.platforms) html += card("🌐 权威信息平台", ch.platforms);
    if (ch.referral) html += card("🤝 内推机制说明", ch.referral);
    $("#channelsWrap").innerHTML = html || '<p class="hint">数据加载中…</p>';
  }
  function renderGuides() {
    $("#guidesWrap").innerHTML = (DATA.guides || []).map(function (g) {
      var res = (g.resources || []).map(function (r) {
        if (!r || !r.url) return "";
        var host = r.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
        return '<li><span class="res-platform">' + esc(r.platform || host) + "</span> <a href=\"" + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.title || host) + "</a>" +
          (r.note ? '<span class="res-note">' + esc(r.note) + "</span>" : "") + "</li>";
      }).join("");
      return '<div class="guide-card"><h3>' + esc(g.category) + "：" + esc(g.title || "") + "</h3><p>" + esc(g.content) + "</p>" +
        (res ? '<h4 class="res-title">🔗 优质资源直达</h4><ul class="res-list">' + res + "</ul>" : "") + "</div>";
    }).join("") || '<p class="hint">数据加载中…</p>';
  }

  /* ---------- 提醒条 ---------- */
  function renderAlert() {
    var opening = [], soon = [];
    DATA.companies.forEach(function (c) {
      if (activeSeason === "summer" && !summerBatches(c).length) return;
      var st = statusOf(c);
      if (st.state === "opening" || (activeSeason === "summer" && st.state === "rolling")) opening.push(c.name);
      else if (st.state === "soon" && st.days != null && st.days <= (activeSeason === "summer" ? 45 : 21)) soon.push(c.name + "（约 " + st.days + " 天后开闸）");
    });
    var parts = [];
    if (opening.length) parts.push("<b>按往年时间，预计正在开放：</b>" + esc(opening.slice(0, 6).join("、")) + (opening.length > 6 ? " 等 " + opening.length + " 家" : ""));
    if (soon.length) parts.push("<b>近期预计开闸：</b>" + esc(soon.slice(0, 5).join("、")));
    if (activeSeason === "summer") {
      parts.push("外资暑期项目常从<b>前一年秋季</b>启动，国内机构多集中在<b>次年 2—5 月</b>，建议提前准备简历与笔面试。");
    } else {
      parts.push("现在正是<b>简历打磨 + 提前批网申</b>的窗口期，别等 11 月才动手。");
    }
    $("#alertBar").innerHTML = "<ul><li>" + parts.join("</li><li>") + "</li></ul>";
  }

  function applySeasonUI() {
    var summer = activeSeason === "summer";
    document.documentElement.dataset.season = activeSeason;
    document.title = "实习网申通 · 2027 " + (summer ? "暑假实习" : "寒假实习");
    var subtitle = $("#seasonSubtitle");
    if (subtitle) subtitle.textContent = "Internship Tracker · 2027 " + (summer ? "暑假实习" : "寒假实习") + " · 12 个学科方向";
    $$("#seasonSwitch button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.season === activeSeason);
      b.setAttribute("aria-pressed", b.dataset.season === activeSeason ? "true" : "false");
    });
    var onlyWrap = $("#seasonOnlyWrap");
    if (onlyWrap) onlyWrap.hidden = !summer;
    var hint = $("#timelineHint");
    if (hint) hint.innerHTML = summer
      ? "根据<b>往年暑期实习时间</b>推算的 2026 年 8 月 — 2027 年 8 月窗口分布。点击色块查看机构详情。"
      : "根据<b>往年网申时间</b>推算的 2026 年 9 月 — 2027 年 3 月窗口分布，虚线 = 全年滚动招聘。点击色块查看机构详情。";
  }
  function setSeason(season) {
    if (season !== "winter" && season !== "summer") return;
    activeSeason = season;
    try { localStorage.setItem(SEASON_KEY, season); } catch (e) {}
    filters.batch = "";
    var batchFilter = $("#batchFilter");
    if (batchFilter) batchFilter.value = "";
    applySeasonUI();
    renderCategories();
    renderDisciplines();
    renderSubDirs();
    updateFacetCounts();
    $("#cityFilter").value = filters.city;
    renderStatStrip();
    renderAlert();
    invalidateTab("list");
    invalidateTab("timeline");
    invalidateTab("progress");
  }

  /* ---------- 标签页懒渲染 ----------
     启动时只渲染当前可见的那个页签。原先 5 个页签开机时一次性全渲染，
     可「投递进度」的 1064 张看板卡、「时间轴」的 1712 个色块、「渠道」「攻略」都不在首屏，
     白白多花约 400ms 渲染时间和上万个 DOM 节点（实测总节点数 36441）。
     现在改成切过去才渲染，切回来直接复用已渲好的 DOM。
     任何会改动某页签数据的地方调 invalidateTab()：正在看的立刻重渲，没在看的等切过去再说。 */
  var currentTab = "list";
  var tabDirty = { list: false, timeline: true, progress: true, channels: true, guides: true };
  var TAB_RENDERER = {
    list: function () { renderList(); },
    timeline: function () { renderTimeline(); },
    progress: function () { renderProgress(); },
    channels: function () { renderChannels(); },
    guides: function () { renderGuides(); }
  };
  function ensureTab(tab) {
    if (!TAB_RENDERER[tab] || !tabDirty[tab]) return;
    tabDirty[tab] = false;
    TAB_RENDERER[tab]();
  }
  function invalidateTab(tab) {
    tabDirty[tab] = true;
    if (tab === currentTab) ensureTab(tab);
  }
  function switchTab(tab) {
    currentTab = tab;
    ensureTab(tab);
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    var moreTick = 0;
    window.addEventListener("scroll", function () {
      if (moreTick) return;
      moreTick = requestAnimationFrame(function () { moreTick = 0; maybeLoadMore(); });
    }, { passive: true });
    $("#seasonSwitch").onclick = function (e) {
      var b = e.target.closest("button[data-season]");
      if (b && b.dataset.season !== activeSeason) setSeason(b.dataset.season);
    };
    $("#seasonOnly").onchange = function () { invalidateTab("list"); };
    $$(".tab").forEach(function (t) {
      t.onclick = function () {
        $$(".tab").forEach(function (x) { x.classList.remove("active"); });
        $$(".tab-pane").forEach(function (x) { x.classList.remove("active"); });
        t.classList.add("active");
        $("#tab-" + t.dataset.tab).classList.add("active");
        switchTab(t.dataset.tab);
      };
    });
    $("#searchBox").oninput = function () { filters.q = this.value.trim(); renderList(); };
    $("#categoryFilters").onclick = function (e) {
      var b = e.target.closest(".chip");
      if (!b) return;
      b.classList.toggle("active");
      filters.cats = $$("#categoryFilters .chip.active").map(function (x) { return x.dataset.cat; });
      updateFacetCounts();
      renderList();
    };
    $("#disciplineFilters").onclick = function (e) {
      var b = e.target.closest(".chip");
      if (!b) return;
      var d = b.dataset.disc;
      if (!d) filters.disc = [];
      else {
        var i = filters.disc.indexOf(d);
        if (i >= 0) filters.disc.splice(i, 1);
        else filters.disc.push(d);
      }
      filters.sub = "";       // 换学科后细分方向重置
      renderDisciplines();   // 重建高亮与「全部」态
      renderSubDirs();
      updateFacetCounts();   // 行业 chip 的家数跟随学科变化
      renderList();
    };
    var subBox = $("#subFilters");
    if (subBox) subBox.onclick = function (e) {
      var b = e.target.closest(".chip");
      if (!b) return;
      var s = b.dataset.sub || "";
      filters.sub = (filters.sub === s) ? "" : s;
      renderSubDirs();
      updateFacetCounts();
      renderList();
    };
    ["cityFilter", "batchFilter", "degreeFilter", "testFilter", "cityHZFilter", "statusFilter"].forEach(function (id) {
      $("#" + id).onchange = function () {
        var map = { cityFilter: "city", batchFilter: "batch", degreeFilter: "degree", testFilter: "test", cityHZFilter: "hz", statusFilter: "status" };
        filters[map[id]] = this.value;
        updateFacetCounts();
        renderList();
      };
    });
    $("#resetFilters").onclick = function () {
      filters = { q: "", cats: [], disc: [], sub: "", city: "", batch: "", degree: "", test: "", hz: "", status: "" };
      $("#searchBox").value = "";
      $$("#categoryFilters .chip.active").forEach(function (x) { x.classList.remove("active"); });
      renderDisciplines();
      renderSubDirs();
      ["cityFilter", "batchFilter", "degreeFilter", "testFilter", "cityHZFilter", "statusFilter"].forEach(function (id) { $("#" + id).value = ""; });
      updateFacetCounts();
      renderList();
    };
    $("#companyList").onclick = function (e) {
      var f = e.target.closest("[data-fav]");
      if (f) {
        var fid = f.dataset.fav;
        if (favorites[fid]) delete favorites[fid]; else favorites[fid] = 1;
        saveFavorites();
        renderList();
        return;
      }
      var b = e.target.closest("[data-detail]");
      if (b) return openDetail(b.dataset.detail);
      var p = e.target.closest(".progress-mini button");
      if (p) {
        var cid = p.parentElement.dataset.company;
        var stage = p.dataset.stage;
        if (progress[cid] && progress[cid].stage === stage) delete progress[cid];
        else progress[cid] = { stage: stage, updated: new Date().toISOString() };
        saveProgress(progress);
        invalidateTab("list");
        invalidateTab("progress");
      }
    };
    // 手机端筛选折叠开关
    var ft = $("#filterToggle");
    if (ft) ft.onclick = function () {
      var panel = $("#filterPanel");
      var open = panel.classList.toggle("open");
      this.textContent = open ? "收起分类与筛选 ▴" : "展开分类与筛选 ▾";
    };
    $("#modalMask").onclick = closeModal;
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });
    $("#timelineCategory").onchange = renderTimeline;
    if ($("#timelineDiscipline")) $("#timelineDiscipline").onchange = renderTimeline;
    $("#timelineWrap").onclick = function (e) {
      var b = e.target.closest("[data-goto]");
      if (b) openDetail(b.dataset.goto);
    };
  }

  /* ---------- 启动 ---------- */
  function normalizeCompanies() {
    DATA.companies.forEach(function (c, i) {
      if (!c.id) c.id = "c" + i;
      applyDefaults(c);
      if (!c.disciplines || !c.disciplines.length) {
        c.disciplines = inferDisciplines(c);
        c.discInferred = true;
      }
      if (!c.subdirs || !c.subdirs.length) c.subdirs = inferSubdirs(c);
    });
  }
  function init() {
    var now = new Date();
    $("#todayText").textContent = "今天是 " + now.getFullYear() + " 年 " + (now.getMonth() + 1) + " 月 " + now.getDate() + " 日";
    $("#updatedAt").textContent = DATA.updatedAt || "整理中";
    // 数据行补 id；新条目自带学科，老条目按主营/专业/技能推断（详情里会标注）
    normalizeCompanies();
    applySeasonUI();
    var fromHash = hashToFilters();   // 从网址恢复筛选（要在 renderCategories 之前，chip 高亮依赖 filters.cats）
    var lv = $("#legendVerifiedDate");
    if (lv) lv.textContent = DATA.verifiedAt ? "（" + DATA.verifiedAt + "）" : "";
    renderFreshness();
    renderStatStrip();
    loadLinkStatus();
    // 用户在同一个标签页里粘贴/切换带筛选的链接（或浏览器前进后退）时，重新应用筛选。
    // 自己写入 hash 用的是 replaceState，不会触发 hashchange，所以这里没有回环。
    window.addEventListener("hashchange", function () {
      if (!hashToFilters()) return;
      $("#searchBox").value = filters.q;
      $("#cityFilter").value = filters.city;
      $("#batchFilter").value = filters.batch;
      $("#degreeFilter").value = filters.degree;
      $("#testFilter").value = filters.test;
      $("#cityHZFilter").value = filters.hz;
      $("#statusFilter").value = filters.status;
      renderDisciplines();
      renderSubDirs();
      updateFacetCounts();
      renderList();
    });
    try { kanbanCat = JSON.parse(localStorage.getItem(LS_KEY + "_kanbanCat")) || {}; } catch (e) { kanbanCat = {}; }
    // 只渲染首屏可见的「公司库」；其余 4 个页签等用户点过去再渲染（见 ensureTab）
    renderCategories();
    renderDisciplines();
    renderSubDirs();
    renderAlert();
    renderList();
    bindEvents();
    // 网址里带了筛选条件：把控件值也回填上（chips 高亮已在 renderCategories 里还原）
    if (fromHash) {
      $("#searchBox").value = filters.q;
      $("#cityFilter").value = filters.city;
      $("#batchFilter").value = filters.batch;
      $("#degreeFilter").value = filters.degree;
      $("#testFilter").value = filters.test;
      $("#cityHZFilter").value = filters.hz;
      $("#statusFilter").value = filters.status;
    }
    // 返回顶部
    var backTop = $("#backTop");
    window.addEventListener("scroll", function () {
      backTop.classList.toggle("show", window.scrollY > 600);
    }, { passive: true });
    backTop.onclick = function () { window.scrollTo({ top: 0, behavior: "smooth" }); };
    // 进度备份：导出/导入
    $("#exportProgress").onclick = function () {
      var payload = { app: "internship-tracker", exportedAt: new Date().toISOString(), progress: progress, favorites: favorites };
      var blob = new Blob([JSON.stringify(payload, null, 1)], { type: "application/json" });
      var a = document.createElement("a");
      var d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = "实习投递进度-" + d.getFullYear() + (d.getMonth() + 1) + d.getDate() + ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    };
    $("#importProgress").onclick = function () { $("#importFile").click(); };
    $("#importFile").onchange = function () {
      var file = this.files[0];
      this.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(reader.result);
          if (!data || typeof data !== "object" || !data.progress) throw new Error("格式不对");
          var np = data.progress || {}, nf = data.favorites || {};
          var pCount = 0, fCount = 0;
          Object.keys(np).forEach(function (k) { progress[k] = np[k]; pCount++; });
          Object.keys(nf).forEach(function (k) { favorites[k] = 1; fCount++; });
          saveProgress(progress);
          saveFavorites();
          // 进度和收藏都变了：两个页签都标脏（当前看的会立刻重渲）
          invalidateTab("list");
          invalidateTab("progress");
          alert("恢复完成：导入 " + pCount + " 条投递进度、" + fCount + " 个收藏。");
        } catch (err) {
          alert("导入失败：" + err.message + "。请确认选择的是本站导出的备份文件。");
        }
      };
      reader.readAsText(file);
    };
    // 供外壳的「搜索直达」与档案预填使用：init 完成后才允许派发筛选事件
    window.__INTERN_READY__ = true;
  }

  /* ---------- 数据加载：全部数据在 Worker 里解析，两阶段回传 ---------- */
  var restStarted = false, baseLoaded = false;
  function requestIdle(fn, timeout) {
    if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: timeout || 1200 });
    else setTimeout(fn, 150);
  }
  function finishRestLoad() {
    window.__INTERN_REST_LOADING__ = false;
    normalizeCompanies();
    $("#updatedAt").textContent = DATA.updatedAt || "整理中";
    renderList();                                  // 先把完整列表与家数接上
    window.__INTERN_REST_DONE__ = true;
    document.dispatchEvent(new Event("intern-data-rest-loaded"));
    /* 分类/学科/概览的计数遍历较贵，放空闲帧补，避免补载完成瞬间再卡一下 */
    requestIdle(function () {
      renderFreshness(); renderStatStrip(); renderCategories(); renderDisciplines(); renderSubDirs();
      renderAlert(); updateFacetCounts();
      tabDirty.timeline = tabDirty.progress = tabDirty.channels = tabDirty.guides = true;
      if (currentTab !== "list") ensureTab(currentTab);
      renderList();
    }, 1500);
  }
  var restFallbackStarted = false;
  function startRestFallback(files) {
    if (restFallbackStarted) return;
    restFallbackStarted = true;
    var i = 0;
    function step() {
      if (i >= files.length) { finishRestLoad(); return; }
      var s = document.createElement("script");
      s.src = "js/" + files[i++];
      s.async = true;
      s.onload = function () { normalizeCompanies(); step(); };
      s.onerror = function () { step(); };
      document.body.appendChild(s);
    }
    requestIdle(step, 600);
  }
  function startAllFallback(all, extras) {
    var s = document.createElement("script");
    s.src = "js/data.plain.js";
    s.async = true;
    s.onload = function () {
      if (window.DATA) DATA = window.DATA;
      if (!baseLoaded) { baseLoaded = true; init(); }
      startRestFallback(extras);
    };
    s.onerror = function () {
      if (!baseLoaded) { baseLoaded = true; init(); }
      startRestFallback(extras);
    };
    document.body.appendChild(s);
  }
  /* 运行时优先加载构建期合并好的 JSON.gz：JSON.parse 比编译 2.9MB JS 快一个数量级。
   Worker 路径保留为降级方案（数据包缺失/解压失败时）。 */
  var DATA_BUNDLE_V = "20261201b";
  function fetchBundle(name) {
    return fetch("js/" + name + ".json.gz?v=" + DATA_BUNDLE_V, { cache: "default" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
      .then(function (buf) {
        var b = new Uint8Array(buf);
        if (b[0] === 0x1f && b[1] === 0x8b) {
          if (typeof DecompressionStream === "undefined") throw new Error("no gzip support");
          return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
        }
        return new TextDecoder().decode(buf);
      })
      .then(function (txt) { return JSON.parse(txt); });
  }
  function startDataPipeline() {
    restStarted = true;
    window.__INTERN_REST_LOADING__ = true;
    var hint = document.getElementById("companyList");
    if (hint && !hint.children.length) hint.innerHTML = '<div class="empty-tip">正在加载机构数据…</div>';
    fetchBundle("data-base").then(function (obj) {
      if (!obj || !obj.companies || !obj.companies.length) throw new Error("empty base");
      window.DATA = obj; DATA = window.DATA; baseLoaded = true; init();
      return fetchBundle("data-full");
    }).then(function (obj) {
      if (!obj || !obj.companies || !obj.companies.length) throw new Error("empty full");
      window.DATA = obj; DATA = window.DATA;
      if (!baseLoaded) { baseLoaded = true; init(); }
      finishRestLoad();
    }).catch(function () { startWorkerPipeline(); });
  }
  function startWorkerPipeline() {
    var extras = (window.__INTERN_REST__ || []).slice();
    var all = ["data.plain.js"].concat(extras);
    function adopt(d) { window.DATA = d; DATA = window.DATA; }
    if (typeof Worker === "function") {
      try {
        var w = new Worker("js/data-worker.js?v=20261125b");
        var settled = false;
        w.onmessage = function (ev) {
          var d = ev.data || {};
          if (!d.ok) {
            try { w.terminate(); } catch (e) {}
            if (!baseLoaded) startAllFallback(all, extras); else startRestFallback(extras);
            return;
          }
          if (d.phase === "base" && d.data) {
            if (!baseLoaded) { baseLoaded = true; adopt(d.data); init(); }
            return;
          }
          if (d.phase === "full" && d.data) {
            if (settled) return; settled = true;
            try { w.terminate(); } catch (e) {}
            adopt(d.data);
            if (!baseLoaded) { baseLoaded = true; init(); }
            finishRestLoad();
          }
        };
        w.onerror = function () {
          try { w.terminate(); } catch (e) {}
          if (!baseLoaded) startAllFallback(all, extras); else startRestFallback(extras);
        };
        w.postMessage({ base: [], files: all });
        return;
      } catch (e) {}
    }
    startAllFallback(all, extras);
  }
  document.addEventListener("DOMContentLoaded", boot);

  /* ---------- 登录门：解密加密数据 ---------- */
  var KEY_CACHE = "itr_session_key";
  function b64ToBuf(b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  function bufToB64(buf) {
    var arr = new Uint8Array(buf), bin = "";
    for (var i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }
  function deriveKey(user, pass, saltBuf) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode(user + ":" + pass), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: saltBuf, iterations: 150000, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
      });
  }
  // v2 数据是「先 gzip 再加密」的（见 tools/encrypt-data.js），解密出来要解压。
  // 用浏览器原生的 DecompressionStream，不引入任何第三方库。
  function gunzip(buf) {
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("浏览器太旧：不支持 gzip 解压，请用新版 Chrome / Edge / Safari"));
    }
    var stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer().then(function (ab) {
      return new TextDecoder().decode(ab);
    });
  }
  function decryptData(key) {
    var enc = window.ENC_DATA;
    var ct = b64ToBuf(enc.ct);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBuf(enc.iv) }, key, ct)
      .then(function (plain) {
        // 老格式（没有 zip 标记）解出来就是 JSON 文本；新格式要先 gunzip
        return enc.zip === "gzip" ? gunzip(plain) : new TextDecoder().decode(plain);
      })
      .then(function (txt) {
        window.DATA = JSON.parse(txt);
        DATA = window.DATA; // 同步闭包变量（加载时指向空对象）
        return true;
      });
  }
  function showLogin(msg) {
    var gate = $("#loginGate");
    gate.hidden = false;
    $("#loginErr").textContent = msg || "";
  }
  function hideLogin() { $("#loginGate").hidden = true; $("#loginErr").textContent = ""; }
  function afterUnlock() {
    hideLogin();
    init();
  }
  function boot() {
    if (!window.ENC_DATA) { startDataPipeline(); return; } // 网页版：数据由 Worker 解析后回传
    // 会话内已解锁：静默解密
    var cached = sessionStorage.getItem(KEY_CACHE);
    if (cached) {
      crypto.subtle.importKey("jwk", JSON.parse(cached), { name: "AES-GCM" }, true, ["decrypt"])
        .then(decryptData)
        .then(afterUnlock)
        .catch(function () { sessionStorage.removeItem(KEY_CACHE); showLogin(); });
      return;
    }
    showLogin();
    function attempt() {
      var u = $("#loginUser").value.trim(), p = $("#loginPass").value;
      if (!u || !p) { $("#loginErr").textContent = "请输入账号和密码"; return; }
      var btn = $("#loginBtn");
      btn.textContent = "解密中…"; btn.disabled = true;
      deriveKey(u, p, b64ToBuf(window.ENC_DATA.salt))
        .then(function (key) {
              return decryptData(key).then(function () {
                  return crypto.subtle.exportKey("jwk", key).then(function (jwk) {
              sessionStorage.setItem(KEY_CACHE, JSON.stringify(jwk));
                    });
          });
        })
        .then(afterUnlock)
        .catch(function (e) {
              btn.textContent = "解锁并进入"; btn.disabled = false;
          $("#loginErr").textContent = "账号或密码错误（或数据损坏）";
        });
    }
    $("#loginBtn").onclick = attempt;
    $("#loginPass").onkeydown = function (e) { if (e.key === "Enter") attempt(); };
    $("#loginUser").onkeydown = function (e) { if (e.key === "Enter") $("#loginPass").focus(); };
  }
})();

/* 前程指北：档案预填与搜索定位 */
(function () {
  function ready(cb) {
    if (window.DATA && DATA.companies && DATA.companies.length) return cb();
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (window.DATA && DATA.companies && DATA.companies.length) { clearInterval(t); cb(); }
      else if (n > 60) clearInterval(t);
    }, 250);
  }
  function applyFocus() {
    var f = new URLSearchParams(location.search).get("focus");
    if (!f) return;
    var c = DATA.companies.filter(function (x) { return x.id === f; })[0];
    var sb = document.getElementById("searchBox");
    if (c && sb && !sb.value) { sb.value = c.name; sb.dispatchEvent(new Event("input")); }
  }
  function applyProfile() {
    // 等模块 init 绑定完筛选事件再派发，否则「搜索直达」只填了输入框、列表没筛
    if (!window.__INTERN_READY__) { setTimeout(applyProfile, 150); return; }
    try {
      var p = JSON.parse(localStorage.getItem("hub_profile_v1") || "null");
      if (p && p.region) {
        var sel = document.getElementById("cityFilter");
        if (sel) {
          var hit = Array.prototype.find.call(sel.options, function (o) { return o.value === p.region || o.textContent === p.region; });
          if (hit) { sel.value = hit.value; sel.dispatchEvent(new Event("change")); }
        }
      }
      applyFocus();
    } catch (e) {}
  }
  ready(applyProfile);
  // 首屏只加载了基础数据；扩展数据补载完成后，再补一次定位（目标可能就在后补的文件里）
  document.addEventListener("intern-data-rest-loaded", applyFocus);
})();
