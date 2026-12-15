/* CET-4 MASTER — app logic */
(function () {
  "use strict";

  let D = window.CET4_DATA;
  const LIB = window.CET4_LIBRARY || [];
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const KEY = "cet4master.v1";
  const isPublicBuild = !!window.CET4_PUBLIC_BUILD;
  const audioBase = String(window.CET4_AUDIO_BASE || "").trim().replace(/\/+$/, "");
  const audioEnabled = !isPublicBuild || !!audioBase;
  const resolveAudio = (p) => {
    if (!p) return "";
    if (/^(?:https?:)?\/\//.test(p) || p.startsWith("blob:") || p.startsWith("data:")) return p;
    if (isPublicBuild) return audioBase ? `${audioBase}/${String(p).replace(/^\/+/, "")}` : "";
    return p;
  };
  const fileUrl = (p) => {
    if (!p) return "";
    if (isPublicBuild) return "";
    return encodeURI(p);
  };

  function paperKeyInfo(data) {
    const keys = (data && data.mock && data.mock.keys) || {};
    const lk = Array.isArray(keys.listening) && keys.listening.length === 25 ? keys.listening : null;
    const rk = Array.isArray(keys.reading) && keys.reading.length === 30 ? keys.reading : null;
    const lAvail = lk ? lk.filter((x) => typeof x === "string" && /^[A-D]$/.test(x)).length : 0;
    const rAvail = rk ? rk.filter((x) => typeof x === "string" && /^[A-P]$/.test(x)).length : 0;
    return { lk, rk, lAvail, rAvail, partial: !!(lAvail < 25 || rAvail < 30), valid: !!(lk && rk && (lAvail || rAvail)) };
  }

  const LIB_SETS = [];
  LIB.forEach((session) => {
    (session.sets || []).forEach((s) => {
      if (s.set >= 1 && s.paper) LIB_SETS.push({ ...s, year: session.year, month: session.month, label: session.label });
    });
  });

  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const defaultStore = () => ({
    writing: { draft: "", self: 0 },
    translation: { draft: "", self: 0 },
    listening: { answers: {}, submitted: false, submittedSec: {}, marked: {} },
    extraListen: { answers: {}, submitted: false },
    extraListenSets: {},
    reading: { answers: {}, submitted: false, submittedTypes: {}, marked: {} },
    paper: {},
    papers: {},
    mistakes: [],
    vocab: [],
    history: [],
    stats: { practice: 0, correct: 0, total: 0, days: {}, dayQuestions: {}, mocks: [], byModule: { listening: { c: 0, t: 0 }, reading: { c: 0, t: 0 }, writing: { c: 0, t: 0, n: 0 }, translation: { c: 0, t: 0, n: 0 } } },
    settings: { target: 500, examDate: "2026-12-12T09:00", examName: "四级", userName: "Candidate", avatar: "", fontScale: 1, fontScaleZh: 1, fontScaleEn: 1, onboarded: false, introSeen: false, modulePaper: {}, ai: { enabled: false, endpoint: "", model: "", key: "" } },
    lastModule: null,
    plan: null
  });

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultStore();
      const s = JSON.parse(raw);
      const d = defaultStore();
      const out = {
        ...d, ...s,
        writing: { ...d.writing, ...(s.writing || {}) },
        translation: { ...d.translation, ...(s.translation || {}) },
        listening: { ...d.listening, ...(s.listening || {}) },
        extraListen: { ...d.extraListen, ...(s.extraListen || {}) },
        extraListenSets: { ...(s.extraListenSets || {}) },
        reading: { ...d.reading, ...(s.reading || {}) },
        paper: { ...d.paper, ...(s.paper || {}) },
        papers: { ...(s.papers || {}) },
        stats: { ...d.stats, ...(s.stats || {}), byModule: { ...d.stats.byModule, ...((s.stats || {}).byModule || {}) } },
        settings: { ...d.settings, ...(s.settings || {}) }
      };
      out.settings.ai = { enabled: false, endpoint: "", model: "", key: "", ...((out.settings || {}).ai || {}) };
      out.settings.fontScaleZh = Number(out.settings.fontScaleZh || out.settings.fontScale || 1);
      out.settings.fontScaleEn = Number(out.settings.fontScaleEn || out.settings.fontScale || 1);
      out.listening.submittedSec = out.listening.submittedSec || {};
      if (out.listening.submitted && !out.listening.submittedSec.A) out.listening.submittedSec.A = true;
      out.reading.submittedTypes = out.reading.submittedTypes || {};
      if (out.reading.submitted && !out.reading.submittedTypes.careful) out.reading.submittedTypes.careful = true;
      return out;
    } catch (e) { return defaultStore(); }
  }

  let S = load();
  let saveTimer = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const save = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; persist(); }, 250);
  };
  window.addEventListener("beforeunload", () => { if (saveTimer) { clearTimeout(saveTimer); persist(); } });

  const ui = {
    view: "dashboard",
    paperId: "2026-06-1",
    modulePaper: Object.assign({ writing: "2026-06-1", listening: "2026-06-1", reading: "2026-06-1", translation: "2026-06-1" }, S.settings.modulePaper || {}),
    practiceTab: "writing",
    listeningSection: "A",
    listenSet: "1",
    extraListenId: "2025-12-1",
    showStems: {},
    showTranscript: false,
    readingType: "careful",
    wRevealed: false,
    wTab: "model",
    tRevealed: false,
    tTab: "reference",
    wCompare: false,
    tCompare: false,
    rate: 1,
    repeat: false,
    timers: {
      w: { left: D.writing.minutes * 60, running: false, id: null },
      t: { left: D.translation.minutes * 60, running: false, id: null }
    },
    mock: null,
    mockPaper: { paper: D.meta.paperPdf, analysis: D.meta.analysisPdf, title: D.mock.title, hasKey: true, textMode: true, pages: 31, imgDir: "assets/paper-2026-06-1/" },
    mockData: null,
    mockPaperId: null,
    mockKind: null,
    mockSources: null,
    mockBusy: false,
    mockPinned: false,
    mockPage: 2,
    mockReadingTab: "banked",
    mockResult: null,
    mistakeFilter: "all",
    vocabQuery: "",
    vocabFilter: "all",
    vocabType: "all",
    trHistory: [],
    aiScores: {},
    aiMeta: {},
    aiLoading: {},
    aiErrors: {},
    scoreView: { writing: false, translation: false },
    planBusy: false,
    planError: ""
  };

  function defaultPaperState() {
    return {
      writing: { draft: "", self: 0 },
      translation: { draft: "", self: 0 },
      listening: { answers: {}, submitted: false, submittedSec: {}, marked: {} },
    extraListen: { answers: {}, submitted: false },
    extraListenSets: {},
      reading: { answers: {}, submitted: false, submittedTypes: {}, marked: {} },
      paper: {}
    };
  }

  function snapshotCurrentPaper() {
    S.papers[ui.paperId] = JSON.parse(JSON.stringify({
      writing: S.writing,
      translation: S.translation,
      listening: S.listening,
      reading: S.reading,
      paper: S.paper
    }));
  }

  function applyPaperState(id) {
    const d = defaultPaperState();
    const st = S.papers[id] || {};
    S.writing = { ...d.writing, ...(st.writing || {}) };
    S.translation = { ...d.translation, ...(st.translation || {}) };
    S.listening = { ...d.listening, ...(st.listening || {}) };
    S.reading = { ...d.reading, ...(st.reading || {}) };
    S.paper = { ...d.paper, ...(st.paper || {}) };
    S.listening.submittedSec = S.listening.submittedSec || {};
    S.reading.submittedTypes = S.reading.submittedTypes || {};
    ui.aiScores = {}; ui.aiMeta = {}; ui.aiLoading = {}; ui.aiErrors = {};
    ui.scoreView = { writing: false, translation: false };
  }

  function loadPaperScript(file) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = file;
      s.onload = () => resolve(window.CET4_PAPER_DATA);
      s.onerror = () => reject(new Error("paper load failed"));
      document.head.appendChild(s);
    });
  }

  async function switchPaper(id) {
    const meta = (window.CET4_TEXT_PAPERS || []).find((p) => p.id === id);
    if (!meta || id === ui.paperId) return;
    window.CET4_PAPER_CACHE = window.CET4_PAPER_CACHE || {};
    if (!window.CET4_PAPER_CACHE["2026-06-1"] && window.CET4_DATA) window.CET4_PAPER_CACHE["2026-06-1"] = window.CET4_DATA;
    snapshotCurrentPaper();
    let data = window.CET4_PAPER_CACHE[id];
    if (!data) {
      try {
        data = await loadPaperScript(meta.file);
      } catch (e) {
        toast("套卷加载失败：" + meta.title);
        return;
      }
      if (!data) { toast("套卷数据为空：" + meta.title); return; }
      window.CET4_PAPER_CACHE[id] = data;
      meta.loaded = true;
    }
    D = data;
    if (!ui.mockPinned) {
      ui.mockData = null;
      ui.mockPaperId = null;
      ui.mockKind = null;
      ui.mockSources = null;
    }
    ui.mockResult = null;
    audio.src = resolveAudio(D.meta && D.meta.audio);
    audio.load();
    ui.paperId = id;
    const keyInfo = paperKeyInfo(D);
    const hasKey = !D.sourceOnly && keyInfo.valid;
    ui.mockPaper = {
      paper: D.meta.paperPdf,
      analysis: D.meta.analysisPdf,
      title: D.mock.title,
      hasKey: hasKey,
      partial: keyInfo.partial,
      textMode: !D.sourceOnly,
      pages: 0,
      imgDir: ""
    };
    applyPaperState(id);
    ui.wRevealed = false; ui.tRevealed = false; ui.showStems = {};
    ui.listeningSection = "A"; ui.readingType = "careful"; ui.showTranscript = false;
    ui.wCompare = false; ui.tCompare = false;
    stopTimer("w"); stopTimer("t");
    ui.timers.w.left = D.writing.minutes * 60;
    ui.timers.t.left = D.translation.minutes * 60;
    save(); render(); window.scrollTo({ top: 0, behavior: "smooth" });
    toast("已切换到 " + meta.title);
  }

  const audio = new Audio();
  audio.preload = "metadata";
  audio.src = resolveAudio(D.meta && D.meta.audio);
  audio.volume = 0.9;

  function sourcePaperView(kind) {
    const src = D.source || {};
    const questions = kind === "listening"
      ? (D.listening.sections || []).flatMap((s) => s.questions || [])
      : kind === "reading"
        ? (D.reading.types || []).flatMap((t) => t.questions || [])
        : [];
    const options = (q) => {
      const entries = Object.entries(q.options || {});
      if (!entries.length) return `<span class="tiny muted">选项请查看原卷。</span>`;
      return `<div class="source-options">${entries.map(([l,v]) => `<span><b>${esc(l)}</b> ${esc(v)}</span>`).join("")}</div>`;
    };
    const link = (href, label, iconName) => href ? `<a class="btn btn-sm" href="${fileUrl(href)}" target="_blank" rel="noopener">${icon(iconName)} ${label}</a>` : "";
    const title = kind === "mock" ? "原卷模考档案" : `${kind === "writing" ? "写作" : kind === "translation" ? "翻译" : kind === "listening" ? "听力" : "阅读"} · 原卷导入`;
    const text = src.extractedText || "当前资料为扫描件或文字层损坏，请打开原卷查看。";
    return `<div class="module-head">
      <button class="back" data-go="${kind === "mock" ? "library" : "practice"}">${icon("back")}</button>
      <div><h1>${title}</h1><div class="sub">${esc(D.mock.title)} · 已导入原卷档案</div></div>
      <div class="spacer"></div><span class="chip">${src.questionCount || 0} 个可识别题目</span>
    </div>
    <div class="source-toolbar card card-pad">
      <div><b>这套资料已接入网站</b><div class="tiny muted" style="margin-top:5px">题干、选项和原卷文字来自工作区中的真题文件。未能校对的答案不会自动判分。${isPublicBuild ? "公开版只发布可搜索的题库文字，原始 PDF、音频和图片请在本地资料目录查看。" : ""}</div></div>
      <div class="row" style="flex-wrap:wrap">${link(src.paperPdf,"打开试卷","file")}${link(src.analysisPdf,"打开解析","check")}${link((src.audio||[])[0],"打开听力","headphone")}</div>
    </div>
    ${questions.length ? `<div class="card card-pad source-question-list"><div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">已识别题目与选项</h3></div>${questions.map((q) => `<details class="source-q"><summary><b>${q.n}.</b> ${esc(q.stem || "原卷题目")}</summary>${options(q)}${q.sourcePage ? `<div class="tiny muted" style="margin-top:6px">原卷第 ${q.sourcePage} 页</div>` : ""}</details>`).join("")}</div>` : ""}
    <details class="card card-pad source-text"><summary><b>查看已导入原卷文字</b><span class="tiny muted">用于搜索和复制</span></summary><pre>${esc(text)}</pre></details>`;
  }

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (n) => `<svg><use href="#i-${n}"/></svg>`;
  const fmt = (sec) => {
    sec = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };
  const countWords = (t) => (t.trim() ? t.trim().split(/\s+/).filter(Boolean).length : 0);

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function modal(title, body, actions, className = "") {
    const root = $("#modalRoot");
    root.innerHTML = `<div class="modal">
      <div class="modal-card ${className}">
        <h3>${esc(title)}</h3>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          ${actions.map((a, i) => `<button class="btn ${a.primary ? "btn-primary" : ""}" data-modal-i="${i}">${esc(a.label)}</button>`).join("")}
        </div>
      </div>
    </div>`;
    const close = () => { root.innerHTML = ""; };
    $$("[data-modal-i]", root).forEach((b) => {
      b.onclick = () => {
        const a = actions[Number(b.dataset.modalI)];
        if (a.onClick) a.onClick();
        close();
      };
    });
    root.querySelector(".modal").addEventListener("click", (e) => { if (e.target.classList.contains("modal")) close(); });
  }

  function confirmBox(title, body, onOk, okLabel = "确认") {
    modal(title, body, [
      { label: "取消" },
      { label: okLabel, primary: true, onClick: onOk }
    ]);
  }

  function examDateLabel() {
    const raw = S.settings.examDate || "";
    return raw ? raw.replace("T", " ").replace(/-/g, ".") : "未设置";
  }

  function examDateShort() {
    const raw = S.settings.examDate || "";
    return raw ? raw.split("T")[0].replace(/-/g, ".") : "未设置";
  }

  function examTimeLeft() {
    const ms = new Date(S.settings.examDate).getTime() - Date.now();
    if (!S.settings.examDate || Number.isNaN(ms)) return "请设置考试时间";
    if (ms <= 0) return "考试已开始";
    const h = Math.floor(ms / 3600000);
    if (h >= 24) return `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
    return `${h} 小时 ${Math.floor((ms % 3600000) / 60000)} 分`;
  }

  function avatarInner(name, avatar) {
    const initial = String(name || "C").trim().slice(0, 1).toUpperCase() || "C";
    return avatar ? `<img src="${esc(avatar)}" alt="">` : esc(initial);
  }

  function syncProfile() {
    const name = S.settings.userName || "Candidate";
    const nameEl = $("#sideName"), targetEl = $("#sideTarget"), labelEl = $("#sideExamLabel");
    const sideAvatar = $("#sideAvatar"), topAvatar = $("#topAvatar");
    if (nameEl) nameEl.textContent = name;
    if (targetEl) targetEl.textContent = `Target ${S.settings.target}+`;
    if (labelEl) labelEl.textContent = `距离 ${examDateLabel()} ${S.settings.examName || "四级"}考试`;
    if (sideAvatar) sideAvatar.innerHTML = avatarInner(name, S.settings.avatar);
    if (topAvatar) topAvatar.innerHTML = avatarInner(name, S.settings.avatar);
  }

  function updateCountdowns() {
    const t = examTimeLeft();
    const a = $("#sideCountdown"), b = $("#examPill");
    if (a) a.textContent = t;
    if (b) b.textContent = "距考试 " + t;
  }

  function setAvatarFromFile(file) {
    if (!file || !file.type.startsWith("image/")) { toast("请选择图片文件"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 128;
        const cv = document.createElement("canvas");
        cv.width = size; cv.height = size;
        const ctx = cv.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        S.settings.avatar = cv.toDataURL("image/jpeg", 0.86);
        save();
        syncProfile();
        const prev = $("#setAvatarPreview");
        if (prev) prev.innerHTML = avatarInner(S.settings.userName, S.settings.avatar);
        toast("头像已更新");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function openIntro(first = false) {
    const body = `<div class="intro-body">
      <div class="intro-lede">这是一个<b>本地优先</b>的四级备考工作台：<b>打开就能练，不注册</b>；学习记录保存在<b>当前浏览器</b>。</div>
      <div class="intro-ai">
        <div class="intro-ai-head">
          <div><div class="intro-ai-kicker">AI 特色 · 可选接入</div><div class="intro-ai-title">AI 特色</div></div>
          <span class="tag purple">不配置也能用</span>
        </div>
        <div class="intro-ai-grid">
          <div class="intro-ai-card"><div class="ic">${icon("spark")}</div><b>写作 / 翻译 AI 评分</b><p>本地规则分和 AI 分并排显示；AI 给出分项、优点、问题、修改建议和修改稿。</p></div>
          <div class="intro-ai-card"><div class="ic">${icon("target")}</div><b>AI 备考计划</b><p>学习报告页根据目标分数、剩余天数、正确率和练习量，生成长期阶段和近期每日安排。</p></div>
          <div class="intro-ai-card"><div class="ic">${icon("grid")}</div><b>免费 / 付费接口</b><p>内置硅基流动、Ollama 和 DeepSeek 配置教程；Key 只保存在本机，导出备份不包含 Key。</p></div>
        </div>
        <div class="intro-ai-note">听力仍然按标准答案自动判分，AI 只参与写作、翻译和备考计划。AI 计划如果生成失败，可以先用本地模板。</div>
      </div>
      <div class="intro-section"><h4>四个训练板块</h4><p>写作、听力、阅读、翻译<b class="intro-key">彼此独立</b>，每个板块顶部可以<b class="intro-key">单独选择套卷</b>，互不影响。</p></div>
      <div class="intro-section"><h4>模拟考试</h4><p>支持随机整卷、随机自由组卷和手动指定套卷；按写作 30、听力 25、阅读 + 翻译 70 分钟分段计时，阅读和翻译在同一阶段内切换；考试中可以暂停/继续；暂停后可先浏览网站其他页面，已做过的题会自动带入答题卡。</p></div>
      <div class="intro-section"><h4>划词与表达库</h4><p>在任意英文上<b class="intro-key">划选</b>，就近查看翻译；可把内容按<b class="intro-key">“词 / 句 / 段”</b>加入表达库，之后按板块和类型筛选复习。</p></div>
      <div class="intro-section"><h4>错题与报告</h4><p>提交后<b class="intro-key">自动收录错题</b>；学习报告记录练习量、正确率、连续学习和模考成绩，并集中展示备考计划。</p></div>
      <div class="intro-section"><h4>建议顺序</h4><p>先做一套听力或阅读，看解析收错题；再用写作/翻译模板练一篇；周末做一次完整模考。</p></div>
    </div>`;
    modal(first ? "欢迎使用 CET-4 MASTER" : "使用介绍", body, [
      { label: "开始使用", primary: true, onClick: () => {
        S.settings.introSeen = true;
        save();
        if (!S.settings.onboarded) setTimeout(() => openSettings(true), 220);
      } }
    ], "intro-modal");
  }

  function openSettings(first = false) {
    const s = S.settings;
    const ai = s.ai || {};
    const body = `
    <div class="settings-shell">
      <div class="settings-hero">
        <div class="avatar avatar-lg" id="setAvatarPreview">${avatarInner(s.userName, s.avatar)}</div>
        <div class="settings-hero-copy">
          <div class="settings-kicker">本机档案</div>
          <b>${esc(s.userName || "Candidate")}</b>
          <span>目标 ${esc(s.target || 500)} 分 · 考试 ${esc(examDateShort())}</span>
        </div>
        <div class="settings-hero-actions">
          <label class="btn btn-sm" for="avatarFile">${icon("plus")} 换头像</label>
          <input id="avatarFile" type="file" accept="image/*" hidden>
          <button class="btn btn-sm btn-ghost" id="avatarClear" type="button">移除</button>
        </div>
      </div>
      <div class="settings-layout">
        <section class="settings-card settings-profile">
          <div class="settings-section-title">备考档案<span class="settings-hint">首页显示</span></div>
          <div class="settings-form profile-form">
            <label class="field-wide"><span class="field-label">你的称呼</span><span class="field-hint">显示在首页问候和侧栏</span><input id="setName" maxlength="20" value="${esc(s.userName || "Candidate")}" placeholder="例如：小明"></label>
            <label><span class="field-label">目标分数</span><span class="field-hint">满分 710，425 分及格</span><input id="setTarget" type="number" min="1" max="710" value="${esc(s.target || 500)}"></label>
            <label><span class="field-label">考试时间</span><span class="field-hint">用于倒计时与进度</span><input id="setDate" type="datetime-local" value="${esc(s.examDate || "2026-12-12T09:00")}"></label>
          </div>
        </section>
        <section class="settings-card sync-box settings-sync">
          <div class="sync-head">
            <div class="sync-mark">${icon("refresh")}</div>
            <div><div class="sync-kicker">备份</div><div class="sync-title">跨设备记录</div></div>
          </div>
          <div class="sync-desc">记录只保存在当前浏览器。换设备时先导出备份，再在另一台设备导入，学习进度就能接上。</div>
          <div class="sync-actions">
            <button class="btn btn-sm" type="button" id="exportData">${icon("file")} 导出备份</button>
            <label class="btn btn-sm" for="importFile">${icon("refresh")} 导入备份</label>
            <input id="importFile" type="file" accept="application/json,.json" hidden>
          </div>
          <div class="sync-note">备份包含学习记录、错题、表达库、草稿、设置和头像；不包含 API Key。</div>
        </section>
        <section class="settings-card ai-settings settings-ai">
          <div class="ai-panel-head">
            <div class="ai-panel-copy">
              <div class="settings-section-title">AI 评分<span class="settings-hint">可选</span></div>
              <p>写作和翻译可以同时查看本地规则分和 API AI 分；本地判分始终离线可用。</p>
            </div>
            <div class="ai-panel-actions">
              <button type="button" class="btn btn-sm ai-guide-btn" id="aiGuideToggle" aria-expanded="${(!ai.enabled || !ai.endpoint || !ai.model) ? "true" : "false"}">${icon("book")} <span>${(!ai.enabled || !ai.endpoint || !ai.model) ? "收起教程" : "免费 API 教程"}</span></button>
              <label class="settings-toggle"><input id="setAiEnabled" type="checkbox" ${ai.enabled ? "checked" : ""}><span><b>启用 API 评分</b><small>不启用也可以正常使用本地判分。</small></span></label>
            </div>
          </div>
          <div class="ai-guide-panel${(!ai.enabled || !ai.endpoint || !ai.model) ? "" : " hidden"}" id="aiGuidePanel">
            <div class="ai-guide-panel-head"><b>API 配置教程</b><span>免费 / 付费方案</span></div>
            <div class="ai-guide-warning"><b>403 / Forbidden？</b>不是你的问题，是 Groq、Google 拒绝了当前网络；国内请用硅基流动或 Ollama。</div>
            <div class="ai-guide">
              <div class="ai-guide-title"><span class="tag green">国内直连</span><b>硅基流动：注册送额度，有免费模型</b></div>
              <div class="ai-guide-step"><b>01</b><div><strong>打开控制台</strong><span>点 <a href="https://cloud.siliconflow.cn/account/ak" target="_blank" rel="noopener">cloud.siliconflow.cn</a>，用手机号或邮箱注册并登录。</span></div></div>
              <div class="ai-guide-step"><b>02</b><div><strong>创建 API Key</strong><span>进入左侧 <code>API 密钥</code>，点 <code>新建 API 密钥</code>，复制以 <code>sk-</code> 开头的 Key。它只完整显示一次。</span></div></div>
              <div class="ai-guide-step"><b>03</b><div><strong>自动填入地址</strong><span>回到本页，点 <button type="button" class="btn btn-sm" data-ai-preset="siliconflow">填入硅基流动配置</button>，接口地址和模型会自动填好。</span></div></div>
              <div class="ai-guide-step"><b>04</b><div><strong>粘贴 Key</strong><span>把 <code>sk-...</code> 粘到本页的 <code>API Key</code> 输入框，并勾选“启用 API 评分”。</span></div></div>
              <div class="ai-guide-step"><b>05</b><div><strong>测试并保存</strong><span>点 <code>测试连接</code>；看到“连接成功”后点“保存设置”。之后到写作/翻译页点“AI 评分”。</span></div></div>
              <div class="ai-guide-note">免费模型会调整：如果提示模型不存在，到控制台“模型广场”筛选价格为 0 的模型，把完整模型 ID 复制到“模型”输入框。示例：<code>Qwen/Qwen3-8B</code>。</div>
            </div>
            <div class="ai-quota-note"><b>免费额度可能不够用。</b>免费模型会限速、排队或调整；遇到 429 或模型下线时，换一个免费模型，或直接使用下面的 DeepSeek 付费接口。</div>
            <div class="ai-paid">
              <div class="ai-paid-head"><div><span class="tag amber">付费备选</span><b>DeepSeek：按量计费</b></div><button type="button" class="btn btn-sm" data-ai-preset="deepseek">填入 DeepSeek 配置</button></div>
              <div class="ai-paid-steps">
                <div><b>01</b><span>打开 <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener">platform.deepseek.com</a>，注册登录。API 和网页版/APP 是两套入口。</span></div>
                <div><b>02</b><span>完成实名认证并充值少量金额，然后在「API Keys」创建 Key，复制 <code>sk-...</code>。</span></div>
                <div><b>03</b><span>回到本页点“填入 DeepSeek 配置”，粘贴 Key，勾选启用，点“测试连接”。</span></div>
                <div><b>04</b><span>测试成功后保存。按 token 扣费，余额不会过期；先用 <code>deepseek-flash</code> 更省。</span></div>
              </div>
              <div class="ai-paid-meta"><code>https://api.deepseek.com/chat/completions</code><span>模型：<code>deepseek-flash</code>（便宜）/ <code>deepseek-v4-pro</code>（更强）</span></div>
            </div>
            <details class="ai-alt">
              <summary>备选：Ollama 本地模型 / 海外网络可用服务</summary>
              <div class="ai-alt-body">
                <div class="ai-alt-row">
                  <div><b>Ollama 本地模型</b><span>完全本地、不花额度、不需要注册；先安装并拉取模型 <code>gpt-oss:20b</code>。</span></div>
                  <div class="ai-alt-actions"><a href="https://ollama.com/download" target="_blank" rel="noopener">下载</a><button type="button" class="btn btn-sm" data-ai-preset="ollama">填入</button></div>
                </div>
                <div class="ai-alt-row">
                  <div><b>Groq / Google Gemini</b><span>需要能正常访问海外服务的网络；出现 403 Forbidden 就是当前 IP 被拒绝，请改用上面的方案。</span></div>
                  <div class="ai-alt-actions"><button type="button" class="btn btn-sm" data-ai-preset="groq">填入 Groq</button><button type="button" class="btn btn-sm" data-ai-preset="gemini">填入 Gemini</button></div>
                </div>
              </div>
            </details>
            <div class="ai-troubleshoot">
              <b>常见错误</b>
              <div><code>401</code><span>Key 填错或已失效：重新复制，注意不要带空格。</span></div>
              <div><code>403</code><span>Key 没权限，或当前网络/IP 被服务商拒绝。Groq/Google 在国内常见；换硅基流动或 Ollama。</span></div>
              <div><code>404</code><span>地址或模型名不对：点“填入”重新填；模型名要到控制台复制完整 ID。</span></div>
              <div><code>429</code><span>免费额度或频率超限：等一会儿、换一个免费模型，或改用 DeepSeek 付费接口。</span></div>
              <div><code>Failed to fetch</code><span>网络或跨域失败：硅基流动和 Ollama 支持浏览器直连；先点对应的“填入”。</span></div>
            </div>
            <div class="ai-tutorial-note">不要把 API Key 发给别人；公开部署建议使用自己的后端代理。</div>
          </div>
          <div class="ai-form-title">接口配置<span>OpenAI 兼容</span></div>
          <div class="settings-form ai-form">
            <label class="field-wide"><span class="field-label">接口地址</span><span class="field-hint">支持 OpenAI 兼容的 /chat/completions 地址，也可以填 /v1 结尾的基址</span><input id="setAiEndpoint" value="${esc(ai.endpoint || "")}" placeholder="https://api.siliconflow.cn/v1/chat/completions" autocomplete="off"></label>
            <label><span class="field-label">模型</span><span class="field-hint">服务商提供的模型名</span><input id="setAiModel" value="${esc(ai.model || "")}" placeholder="Qwen/Qwen3-8B" autocomplete="off"></label>
            <label><span class="field-label">API Key</span><span class="field-hint">只保存在本机，不写进导出备份</span><input id="setAiKey" type="password" value="${esc(ai.key || "")}" placeholder="粘贴你的 Key" autocomplete="new-password"></label>
          </div>
          <div class="ai-mini-note">Key 只保存在本机，不写进导出备份；浏览器直连接口时，服务商需要允许跨域。</div>
          <div class="ai-form-actions">
            <button type="button" class="btn btn-sm" id="aiTest">${icon("check")} 测试连接</button>
            <span class="ai-test-status" id="aiTestStatus">填好地址、模型和 Key 后，先测试，再保存。</span>
          </div>
        </section>
      </div>
    </div>`;
    modal(first ? "欢迎，先设置你的备考目标" : "个人设置", body, [
      { label: first ? "稍后再说" : "取消", onClick: () => { if (first) { S.settings.onboarded = true; save(); } } },
      { label: first ? "保存并开始" : "保存设置", primary: true, onClick: () => {
        const name = ($("#setName")?.value || "").trim();
        const target = Number($("#setTarget")?.value || 500);
        const date = $("#setDate")?.value || s.examDate;
        S.settings.userName = name || "Candidate";
        S.settings.target = Math.max(1, Math.min(710, Math.round(target) || 500));
        S.settings.examDate = date;
        S.settings.ai = {
          enabled: !!($("#setAiEnabled") && $("#setAiEnabled").checked),
          endpoint: (($("#setAiEndpoint") && $("#setAiEndpoint").value) || "").trim(),
          model: (($("#setAiModel") && $("#setAiModel").value) || "").trim(),
          key: (($("#setAiKey") && $("#setAiKey").value) || "").trim()
        };
        S.settings.onboarded = true;
        save();
        syncProfile();
        updateCountdowns();
        render();
        toast("设置已保存");
      } }
    ], "settings-modal");
    const presets = {
      siliconflow: { label: "硅基流动", endpoint: "https://api.siliconflow.cn/v1/chat/completions", model: "Qwen/Qwen3-8B", key: "" },
      deepseek: { label: "DeepSeek", endpoint: "https://api.deepseek.com/chat/completions", model: "deepseek-flash", key: "" },
      ollama: { label: "Ollama", endpoint: "http://localhost:11434/v1/chat/completions", model: "gpt-oss:20b", key: "ollama" },
      groq: { label: "Groq", endpoint: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", key: "" },
      gemini: { label: "Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", key: "" }
    };
    $$("[data-ai-preset]", $("#modalRoot")).forEach((b) => {
      b.onclick = () => {
        const preset = presets[b.dataset.aiPreset];
        if (!preset) return;
        const ep = $("#setAiEndpoint"), model = $("#setAiModel"), key = $("#setAiKey"), enabled = $("#setAiEnabled");
        if (ep) ep.value = preset.endpoint;
        if (model) model.value = preset.model;
        if (key) key.value = preset.key || "";
        if (enabled) enabled.checked = true;
        toast(`已填入 ${preset.label} 示例；请补上自己的 Key 后保存`);
      };
    });
    const aiGuideToggle = $("#aiGuideToggle");
    if (aiGuideToggle) aiGuideToggle.addEventListener("click", () => {
      const panel = $("#aiGuidePanel");
      if (!panel) return;
      const open = panel.classList.toggle("hidden") === false;
      aiGuideToggle.setAttribute("aria-expanded", open ? "true" : "false");
      aiGuideToggle.innerHTML = `${icon("book")} <span>${open ? "收起教程" : "API 配置教程"}</span>`;
    });
    const aiTest = $("#aiTest");
    if (aiTest) aiTest.addEventListener("click", () => testAiConnection(aiTest));
    const avFile = $("#avatarFile");
    if (avFile) avFile.addEventListener("change", (e) => setAvatarFromFile(e.target.files[0]));
    const avClear = $("#avatarClear");
    if (avClear) avClear.addEventListener("click", () => {
      S.settings.avatar = "";
      save(); syncProfile();
      const prev = $("#setAvatarPreview");
      if (prev) prev.innerHTML = avatarInner(S.settings.userName, "");
      toast("头像已移除");
    });
    const exportBtn = $("#exportData");
    if (exportBtn) exportBtn.addEventListener("click", exportData);
    const importFile = $("#importFile");
    if (importFile) importFile.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) importData(file);
      e.target.value = "";
    });
  }

  function exportData() {
    const store = JSON.parse(JSON.stringify(S));
    if (store.settings && store.settings.ai) delete store.settings.ai.key;
    const payload = {
      app: "CET4-MASTER",
      version: 1,
      exportedAt: new Date().toISOString(),
      store
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cet4master-backup-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("备份已导出");
  }

  function importData(file) {
    const read = file.text
      ? file.text()
      : new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ""));
        fr.onerror = reject;
        fr.readAsText(file);
      });
    read.then((text) => {
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { toast("备份文件格式不正确"); return; }
      const store = parsed && parsed.store ? parsed.store : parsed;
      if (!store || typeof store !== "object" || !store.settings) {
        toast("这不是 CET-4 MASTER 的备份文件");
        return;
      }
      confirmBox("导入备份？", "会覆盖当前浏览器里的学习记录、错题和草稿，导入后页面会刷新。", () => {
        const currentAiKey = (S.settings && S.settings.ai && S.settings.ai.key) || "";
        if (store.settings) store.settings.ai = { ...((store.settings && store.settings.ai) || {}), key: ((store.settings.ai && store.settings.ai.key) || currentAiKey) };
        localStorage.setItem(KEY, JSON.stringify(store));
        location.reload();
      }, "覆盖导入");
    }).catch(() => toast("读取备份失败"));
  }

  function applyFontScales(zhValue, enValue, persist = true) {
    const zh = Math.max(0.8, Math.min(1.4, Number(zhValue) || 1));
    const en = Math.max(0.8, Math.min(1.8, Number(enValue) || 1));
    document.documentElement.style.setProperty("--zh-scale", String(zh));
    document.documentElement.style.setProperty("--en-scale", String(en));
    const zhRange = $("#fontRangeZh"), enRange = $("#fontRangeEn");
    const zhLabel = $("#fontValueZh"), enLabel = $("#fontValueEn");
    if (zhRange) zhRange.value = Math.round(zh * 100);
    if (enRange) enRange.value = Math.round(en * 100);
    if (zhLabel) zhLabel.textContent = `${Math.round(zh * 100)}%`;
    if (enLabel) enLabel.textContent = `${Math.round(en * 100)}%`;
    S.settings.fontScaleZh = zh;
    S.settings.fontScaleEn = en;
    S.settings.fontScale = zh;
    if (persist) save();
  }

  function applyFontScale(value, persist = true) {
    applyFontScales(value, value, persist);
  }

  function toggleFontPop(show) {
    const el = $("#fontPop");
    if (!el) return;
    if (show === undefined) el.classList.toggle("open");
    else el.classList.toggle("open", show);
  }

  function streak() {
    let n = 0;
    const d = new Date();
    while (true) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (S.stats.days[k]) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }

  function objectiveStats() {
    const bm = S.stats.byModule || {};
    const c = Number((bm.listening && bm.listening.c) || 0) + Number((bm.reading && bm.reading.c) || 0);
    const t = Number((bm.listening && bm.listening.t) || 0) + Number((bm.reading && bm.reading.t) || 0);
    return { c, t };
  }

  function accuracy() {
    const o = objectiveStats();
    return o.t ? Math.round((o.c / o.t) * 100) : 0;
  }

  const MODULE_WEIGHT = { listening: 1, reading: 1, writing: 3, translation: 3 };

  function addDays(count = 1) {
    const k = todayKey();
    S.stats.days[k] = (S.stats.days[k] || 0) + count;
  }

  function addQuestions(module, count) {
    const k = todayKey();
    S.stats.dayQuestions = S.stats.dayQuestions || {};
    const day = S.stats.dayQuestions[k] || (S.stats.dayQuestions[k] = {});
    day[module] = (day[module] || 0) + Math.max(1, count || 0);
  }

  function dayRaw(key) {
    const day = S.stats.dayQuestions && S.stats.dayQuestions[key];
    if (!day) return S.stats.days[key] || 0;
    return Object.keys(day).reduce((sum, m) => sum + (day[m] || 0), 0);
  }

  function dayWeighted(key) {
    const day = S.stats.dayQuestions && S.stats.dayQuestions[key];
    if (!day) return S.stats.days[key] || 0;
    return Object.keys(day).reduce((sum, m) => sum + (day[m] || 0) * (MODULE_WEIGHT[m] || 1), 0);
  }

  function recordResult(module, correct, total) {
    S.stats.practice += 1;
    if (module === "listening" || module === "reading") {
      S.stats.correct += correct;
      S.stats.total += total;
    }
    const m = S.stats.byModule[module] || (S.stats.byModule[module] = { c: 0, t: 0 });
    m.c = (m.c || 0) + correct;
    m.t = (m.t || 0) + total;
    m.n = (m.n || 0) + 1;
    addDays(1);
    addQuestions(module, total);
  }

  function addMistake(item) {
    if (!item || !item.n) return;
    const id = `${item.module}-${item.n}-${item.source || ""}`;
    if (S.mistakes.some((m) => m.id === id)) return;
    S.mistakes.unshift({ id, ...item, time: Date.now(), mastered: false });
    if (S.mistakes.length > 200) S.mistakes.length = 200;
  }

  function mistakeTypeLabel(module, n) {
    const num = Number(n);
    if (module === "listening") {
      if (num <= 7) return "听力 · 新闻报道";
      if (num <= 15) return "听力 · 长对话";
      return "听力 · 短文听力";
    }
    if (num >= 26 && num <= 35) return "选词填空";
    if (num >= 36 && num <= 45) return "长篇匹配";
    if (num >= 46 && num <= 50) return "仔细阅读 · Passage One";
    if (num >= 51 && num <= 55) return "仔细阅读 · Passage Two";
    return "阅读";
  }

  function sourceMatchesCurrentPaper(source) {
    const cnSets = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    const sm = String(source || "").match(/(\d{4})\s*[.\-年]\s*(\d{1,2})[\s\S]*?第\s*([一二三四五六七八九\d])\s*套/);
    const dm = String((D && D.mock && D.mock.title) || "").match(/(\d{4})年\s*(\d{1,2})月[\s\S]*?第\s*([一二三四五六七八九\d])\s*套/);
    if (!sm || !dm) return false;
    const smSet = cnSets[sm[3]] || Number(sm[3]);
    const dmSet = cnSets[dm[3]] || Number(dm[3]);
    return sm[1] === dm[1] && Number(sm[2]) === Number(dm[2]) && smSet === dmSet;
  }

  function paperQuestionStem(module, n) {
    if (!D) return "";
    const num = Number(n);
    if (module === "listening") {
      const q = (D.listening.sections || []).reduce((a, sec) => a.concat(sec.questions || []), []).find((x) => Number(x.n) === num);
      return q ? q.stem : "";
    }
    const q = (D.reading.types || []).reduce((a, type) => a.concat(type.questions || []), []).find((x) => Number(x.n) === num);
    return q ? q.stem : "";
  }

  function addVocab(v) {
    if (!v || !v.en) return;
    if (S.vocab.some((x) => x.en.toLowerCase() === v.en.toLowerCase())) { toast("已在表达本中"); return; }
    S.vocab.unshift({ ...v, type: v.type || vocabType(v.en), time: Date.now() });
    save();
    toast("已收藏到表达本");
  }

  function isFav(en) {
    return S.vocab.some((x) => x.en.toLowerCase() === String(en).toLowerCase());
  }

  function removeVocab(en) {
    if (!en) return;
    const k = String(en).toLowerCase();
    S.vocab = S.vocab.filter((v) => v.en.toLowerCase() !== k);
    save();
    toast("已移出表达本");
  }

  /* ---------------- views ---------------- */

  function greeting() {
    // CET 场景固定按北京时间（UTC+8）问候，避免电脑时区设置错误时一直显示晚上好。
    const h = (new Date().getUTCHours() + 8) % 24;
    if (h < 6) return "凌晨好";
    if (h < 12) return "早上好";
    if (h < 18) return "下午好";
    return "晚上好";
  }

  function refreshGreeting() {
    const el = $("#heroGreeting");
    if (!el) return;
    const g = greeting();
    if (el.textContent !== g) el.textContent = g;
  }

  function ring(pct) {
    const p = Math.max(0, Math.min(100, pct));
    const c = 2 * Math.PI * 46;
    return `<div class="ring">
      <svg viewBox="0 0 104 104">
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b58aff"/><stop offset="1" stop-color="#55a5ff"/></linearGradient></defs>
        <circle class="track" cx="52" cy="52" r="46"/>
        <circle class="bar" cx="52" cy="52" r="46" stroke-dasharray="${c}" stroke-dashoffset="${c - (c * p) / 100}"/>
      </svg>
      <div class="val">${p}%</div>
    </div>`;
  }

  function listeningMeta() {
    if (isPublicBuild) return "1 套 · 25 题";
    const extra = window.CET4_EXTRA_LISTENING || [];
    const sets = extra.length + 1;
    const questions = 25 + extra.reduce((n, s) => n + ((s.questions || []).length), 0);
    return `${sets} 套 · ${questions} 题`;
  }

  function moduleCard(o) {
    return `<div class="module" data-go="${o.view}" style="--icon-bg:${o.bg};--icon-c:${o.color};--glow:${o.glow}">
      <div class="m-icon">${icon(o.icon)}</div>
      <div class="arrow">${icon("arrow")}</div>
      <h3>${o.zh}</h3>
      <div class="m-vol"><span class="m-vol-k">已练</span><b>${o.vol ?? 0}</b><span>${o.unit || "题"}</span><em>今日 +${o.today ?? 0}</em></div>
      <div class="bar"><i style="width:${o.pct}%"></i></div>
      <div class="meta"><span>${o.meta}</span><span>本套 ${o.pct}%</span></div>
    </div>`;
  }

  function modulePaperSelect(module) {
    const cur = ui.modulePaper[module] || ui.paperId;
    const papers = window.CET4_TEXT_PAPERS || [];
    const curPaper = papers.find((p) => p.id === cur) || papers[0] || { title: "选择套卷" };
    return `<div class="paper-picker" data-paper-picker="${module}">
      <button type="button" class="paper-picker-btn" data-paper-picker-toggle="${module}" title="切换本板块套卷">
        <span>${esc(curPaper.title)}</span><span class="pp-caret">▾</span>
      </button>
      <div class="paper-picker-menu">
        ${papers.map((p) => `<button type="button" class="paper-picker-opt ${cur === p.id ? "sel" : ""}" data-module-paper-option="${module}" data-paper-id="${p.id}">${esc(p.title)}</button>`).join("")}
      </div>
    </div>`;
  }

  const views = {};

  views.dashboard = () => {
    const listeningAnswered = Object.keys(S.listening.answers).length;
    const readingAnswered = Object.keys(S.reading.answers).length +
      ["r-banked", "r-matching", "r-careful2"].reduce((n, k) => n + Object.keys((S.paper[k] || {}).answers || {}).length, 0);
    const lp = Math.round((listeningAnswered / 25) * 100);
    const rp = Math.round((readingAnswered / 30) * 100);
    const wp = S.writing.draft.trim() ? 70 : 0;
    const tp = S.translation.draft.trim() ? 70 : 0;
    const done = Math.round((lp + rp + wp + tp) / 4);
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      week.push({ label: ["日", "一", "二", "三", "四", "五", "六"][d.getDay()], raw: dayRaw(k), v: dayWeighted(k) });
    }
    const max = Math.max(1, ...week.map((x) => x.v));
    const bm = S.stats.byModule || {};
    const today = (S.stats.dayQuestions && S.stats.dayQuestions[todayKey()]) || {};
    const vol = (m) => Number((bm[m] && (bm[m].t || bm[m].n)) || 0);
    const volToday = (m) => Number(today[m] || 0);
    const volRows = [
      ["listening", "听力", "Listening", "headphone", "#55a5ff", "rgba(85,165,255,.12)", "题"],
      ["reading", "阅读", "Reading", "book", "#5ee0b0", "rgba(94,224,176,.1)", "题"],
      ["writing", "写作", "Writing", "pen", "#b58aff", "rgba(181,138,255,.12)", "次"],
      ["translation", "翻译", "Translation", "globe", "#ffc46b", "rgba(255,196,107,.1)", "次"]
    ];

    return `
    <div class="hero">
      <div class="hero-main">
        <div class="eyebrow">${examDateShort()} · ${esc(S.settings.examName || "四级")}</div>
        <h1><span id="heroGreeting" title="按北京时间显示">${greeting()}</span>，<em>把节奏稳住。</em></h1>
        <p>今天只做三件事：一套听力、一篇仔细阅读、背熟作文框架。别在最后阶段开新坑。</p>
        <div class="hero-actions">
          ${(() => {
            const meta = { writing: ["写作", "pen"], listening: ["听力", "headphone"], reading: ["阅读", "book"], translation: ["翻译", "globe"] };
            const last = S.lastModule && meta[S.lastModule.view] ? S.lastModule.view : null;
            const [label, ico] = last ? meta[last] : ["开始训练", "grid"];
            return `<button class="btn btn-primary btn-lg" data-go="${last || "practice"}">${icon(ico)} ${last ? "继续" + label + "训练" : label}</button>`;
          })()}
          <button class="btn btn-lg" data-go="mock">${icon("file")} 进入模拟考试</button>
        </div>
      </div>
      <div class="hero-side">
        <div class="card ring-card">
          ${ring(done)}
          <div class="ring-info">
            <div class="k">完成度</div>
            <div class="v">当前套卷</div>
            <div class="s">今日 ${dayRaw(todayKey())} 题</div>
          </div>
        </div>
      </div>
    </div>

    <div class="stat-strip">
      <div class="stat-cell"><div class="k">${icon("flame")} 连续学习</div><div class="v">${streak()} <small>天</small></div><div class="d">保持节奏比突击更重要</div></div>
      <div class="stat-cell"><div class="k">${icon("check")} 客观题正确率</div><div class="v">${accuracy()}<small>%</small></div><div class="d">累计 ${objectiveStats().t} 题</div></div>
      <div class="stat-cell"><div class="k">${icon("target")} 目标分数</div><div class="v">${S.settings.target}<small>+</small></div><div class="d">四级 425 分及格</div></div>
      <div class="stat-cell"><div class="k">${icon("clock")} 距离考试</div><div class="v" style="font-size:20px">${examTimeLeft()}</div><div class="d">${examDateLabel()}</div></div>
    </div>

    <div class="section-title"><h2>专项训练</h2></div>
    <div class="module-grid">
      ${moduleCard({ title: "Writing", zh: "写作", icon: "pen", view: "writing", pct: wp, vol: vol("writing"), unit: "次", today: volToday("writing"), meta: "真题写作 · 参考范文", bg: "rgba(181,138,255,.12)", color: "#b58aff", glow: "rgba(135,86,232,.18)" })}
      ${moduleCard({ title: "Listening", zh: "听力", icon: "headphone", view: "listening", pct: lp, vol: vol("listening"), unit: "题", today: volToday("listening"), meta: listeningMeta(), bg: "rgba(85,165,255,.12)", color: "#55a5ff", glow: "rgba(85,165,255,.16)" })}
      ${moduleCard({ title: "Reading", zh: "阅读", icon: "book", view: "reading", pct: rp, vol: vol("reading"), unit: "题", today: volToday("reading"), meta: "四题型 · 30 题", bg: "rgba(94,224,176,.1)", color: "#5ee0b0", glow: "rgba(94,224,176,.13)" })}
      ${moduleCard({ title: "Translation", zh: "翻译", icon: "globe", view: "translation", pct: tp, vol: vol("translation"), unit: "次", today: volToday("translation"), meta: "汉译英 · 参考译文", bg: "rgba(255,196,107,.1)", color: "#ffc46b", glow: "rgba(255,196,107,.13)" })}
    </div>

    <div class="grid g2" style="margin-top:16px">
      <div class="card chart-card">
        <div class="row-between"><h2 style="font-size:15px;margin:0">近 7 天练习</h2><span class="tiny muted">数字为实际题量 · 柱高按加权（写译 ×3）</span></div>
        ${week.some((x) => x.raw) ? `<div class="bars">${week.map((x) => `<div class="b" title="实际 ${x.raw} 题 · 加权 ${x.v}"><b class="b-num ${x.raw ? "" : "zero"}">${x.raw}</b><div class="b-track"><i class="${x.v ? "" : "empty"}" style="height:${Math.max(6, (x.v / max) * 100)}%"></i></div><span>周${x.label}</span></div>`).join("")}</div>` : `<div class="bars-empty"><b>本周还没有练习记录</b><span>完成一套听力或阅读后，这里会显示每天的训练量</span></div>`}
      </div>
      <div class="card card-pad vol-card">
        <div class="row-between"><h2 style="font-size:15px;margin:0">各板块训练量</h2><span class="tiny muted">累计 / 今日</span></div>
        <div class="vol-list">
          ${volRows.map(([id, zh, en, ic, color, bg, unit]) => `<div class="vol-row">
            <div class="vol-ic" style="background:${bg};color:${color}">${icon(ic)}</div>
            <div class="vol-name"><b>${zh}</b><span>${en} · 今日 +${volToday(id)}</span></div>
            <div class="vol-val"><b>${vol(id)}</b><span>${unit}</span></div>
          </div>`).join("")}
        </div>
        <div class="tiny muted" style="margin-top:10px">写作、翻译按完成检查的次数统计。</div>
      </div>
    </div>`;
  };

  views.practice = () => {
    const cards = [
      { n: "01", t: "Writing", zh: "写作", icon: "pen", view: "writing", color: "#b58aff", bg: "rgba(181,138,255,.12)", desc: "真题题目、计时写作、参考范文、高分词汇与句型，支持用户作文与范文对比。", meta: "1 道真题 · 范文已录入" },
      { n: "02", t: "Listening", zh: "听力", icon: "headphone", view: "listening", color: "#55a5ff", bg: "rgba(85,165,255,.12)", desc: "真题音频在线播放，支持暂停、拖动、0.75×–2.0× 倍速、复读与音量调节。", meta: listeningMeta() },
      { n: "03", t: "Reading", zh: "阅读", icon: "book", view: "reading", color: "#5ee0b0", bg: "rgba(94,224,176,.1)", desc: "文章与题目分栏，统一提交后自动批改，显示正确答案、定位句与干扰项分析。", meta: "四题型 · 30 题" },
      { n: "04", t: "Translation", zh: "翻译", icon: "globe", view: "translation", color: "#ffc46b", bg: "rgba(255,196,107,.1)", desc: "汉译英真题、独立计时、参考译文、高分版与低配版对照、固定搭配与句型分析。", meta: "尊师重教 · 参考译文已录入" }
    ];
    return `
    <div class="practice-page">
    <div class="page-head"><div><h1 class="page-title">专题训练</h1><div class="page-sub">四个独立板块，按考试题型逐个突破。写作与翻译分开训练。</div></div></div>
    <div class="practice-grid">
      ${cards.map((c) => `<div class="card practice-card" data-go="${c.view}" style="--icon-bg:${c.bg};--icon-c:${c.color}">
        <div class="num">${c.n}</div>
        <div class="p-icon">${icon(c.icon)}</div>
        <h3>${c.zh}</h3>
        <p>${c.desc}</p>
        <div class="foot"><span class="enter-link" style="margin-left:auto;color:${c.color}">进入训练 →</span></div>
      </div>`).join("")}
    </div>
    </div>`;
  };

  /* ---------------- writing ---------------- */

  function favBtn(v, src) {
    return `<button class="fav ${isFav(v.en) ? "on" : ""}" data-action="fav" data-en="${esc(v.en)}" data-zh="${esc(v.zh)}" data-note="${esc(v.note || "")}" data-src="${esc(src)}" title="收藏">${icon("bookmark")}</button>`;
  }

  function writingTimer() {
    return `<div class="timer-row">
      <div class="timer ${ui.timers.w.left <= 300 ? "warn" : ""}" id="wTimer">${fmt(ui.timers.w.left)}</div>
      <button class="btn btn-sm" data-action="w-toggle">${ui.timers.w.running ? icon("pause") + "暂停" : icon("play") + "开始"}</button>
      <button class="btn btn-sm btn-ghost" data-action="w-reset">${icon("refresh")}重置</button>
      <span class="tiny muted">建议 30 分钟，5 分钟列提纲</span>
    </div>`;
  }

  function answerTabs(kind) {
    const tabs = kind === "w"
      ? [["model", "参考范文"], ["translation", "中文译文"], ["vocab", "高分词汇"], ["patterns", "优秀句型"], ["structure", "审题与结构"]]
      : [["reference", "参考译文"], ["simple", "稳妥版"], ["vocab", "重点词汇"], ["collocations", "固定搭配"], ["structures", "句式分析"], ["alternatives", "替换表达"]];
    const cur = kind === "w" ? ui.wTab : ui.tTab;
    return `<div class="answer-tabs">${tabs.map(([k, l]) => `<button class="tab ${cur === k ? "active" : ""}" data-action="${kind}-tab" data-tab="${k}">${l}</button>`).join("")}</div>`;
  }

  function writingAnswer() {
    const w = D.writing;
    if (ui.wTab === "model") {
      if (!w.model || !w.model.length) return `<div class="empty">本套参考范文暂缺，可先用 AI 评分或对照题目自行修改。</div>`;
      return `<div class="answer-body en translatable">${w.model.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
    }
    if (ui.wTab === "translation") {
      return `<div class="answer-body translatable">${w.translation.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
    }
    if (ui.wTab === "vocab") {
      return `<div class="vocab-list">${w.vocab.map((v) => `<div class="vocab-item translatable"><div><div class="en">${esc(v.en)}</div><div class="zh">${esc(v.zh)}</div><div class="note">${esc(v.note)}</div></div>${favBtn(v, "写作")}</div>`).join("")}</div>`;
    }
    if (ui.wTab === "patterns") {
      return w.patterns.map((p) => `<div class="pattern translatable"><div class="en">${esc(p.en)}</div><div class="zh">${esc(p.zh)}</div></div>`).join("") +
        `<div class="divider"></div><div class="tiny muted">连接词：${w.connectors.map(esc).join(" · ")}</div>`;
    }
    return `<div class="answer-body translatable"><p>${esc(w.analysis)}</p><div class="divider"></div>${w.tips.map((t) => `<p>· ${esc(t)}</p>`).join("")}</div>`;
  }

  function hasCJK(v) { return /[一-鿿]/.test(String(v || "")); }

  function paperShortLabel() {
    const m = (D && D.meta) || {};
    const parts = String(m.examSessionId || "").split(".");
    if (parts.length === 2) return `${Number(parts[0])}年${Number(parts[1])}月第${m.paperNumber || 1}套`;
    return "当前套卷";
  }

  const WRITING_TOPIC_ZH = {
    "2016-06-1": "向大学老师表达感谢",
    "2016-06-2": "向帮助过你的朋友表达感谢",
    "2016-12-1": "毕业后选择工作还是读研",
    "2016-12-2": "毕业后选择国企还是合资企业",
    "2017-06-1": "出售二手电脑的校园广告",
    "2017-06-2": "出售二手自行车的广告",
    "2017-06-3": "在校园网站出售教材",
    "2017-12-1": "如何处理亲子关系",
    "2017-12-2": "如何处理师生关系",
    "2018-06-1": "阅读能力的重要性及培养方法",
    "2018-06-2": "写作能力的重要性及培养方法",
    "2018-12-1": "在大城市生活面临的挑战",
    "2018-12-2": "出国留学面临的挑战",
    "2019-06-1": "帮助老年人的志愿活动",
    "2019-06-2": "学生会组织的本地农场参观",
    "2019-12-1": "向外国朋友推荐教英语的城市",
    "2019-12-2": "向外国朋友推荐学习中文的地方",
    "2020-09-1": "在线图书馆",
    "2020-09-3": "在线词典",
    "2020-12-1": "教育方式的改变",
    "2020-12-2": "交通方式的改变",
    "2021-06-1": "人们是否正在对科技上瘾",
    "2021-06-2": "科技是否让人变懒",
    "2021-12-1": "为新生入学活动写一份提案",
    "2021-12-2": "写一份关于组织演讲比赛的提案",
    "2021-12-3": "校园旧书回收项目",
    "2022-06-1": "向学校图书馆提交改善服务的建议",
    "2022-06-3": "改善学校诊所服务的提案",
    "2022-09-1": "申请参加乡村支教活动",
    "2022-09-2": "教师节庆祝活动",
    "2022-09-3": "毕业生分享求职经验",
    "2022-12-1": "体育锻炼对大学成功的作用",
    "2022-12-2": "大学生养成健康生活方式的重要性",
    "2023-03-1": "职业规划讲座纪要",
    "2023-03-2": "著名学者讲座",
    "2023-03-3": "职业规划讲座",
    "2023-06-1": "关于在线课程优缺点的调查回应",
    "2023-06-2": "与同学保持友好关系的方法及好处",
    "2023-12-1": "最难忘的校园活动",
    "2023-12-2": "家乡近年来的发展",
    "2024-06-1": "大学图书馆是否应向公众开放",
    "2024-06-2": "大学体育设施是否应向公众开放",
    "2024-12-1": "中国快递行业发展及其影响",
    "2024-12-2": "学生如何为绿色校园做贡献",
    "2025-06-1": "是否应将大学语文设为必修课",
    "2025-06-2": "AI 技术辅助学习的合理使用",
    "2025-12-1": "建议学生会如何更好地丰富学生生活",
    "2025-12-2": "是否应要求大学生学习学术写作",
    "2026-06-1": "机器人未来在校园中的应用",
    "2026-06-2": "如何让校园生活更便利的建议"
  };

  function writingDisplayTitle(w) {
    const id = (D.meta && D.meta.paperId) || "";
    if (WRITING_TOPIC_ZH[id]) return WRITING_TOPIC_ZH[id];
    const tz = String(w.titleZh || "").trim();
    const title = String(w.title || "").trim();
    if (!tz || tz === "写作" || tz === "Writing") return hasCJK(title) ? title : paperShortLabel();
    return hasCJK(tz) ? tz : paperShortLabel();
  }

  views.writing = () => {
    if (D.sourceOnly) return sourcePaperView("writing");
    const w = D.writing;
    const words = countWords(S.writing.draft);
    const shortTitle = writingDisplayTitle(w);
    return `
    <div class="module-head subjective-head">
      <button class="back" data-go="practice">${icon("back")}</button>
      <div><h1>写作</h1><div class="sub">${esc(shortTitle)} · ${w.minutes} 分钟 · 120–180 词</div></div>
      <div class="spacer"></div>
      ${modulePaperSelect("writing")}
    </div>
    <div class="work-grid writing-grid">
      <div class="writing-main">
        <div class="card prompt-card">
          <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">题目</h3><span class="tag purple">写作</span></div>
          <div class="prompt-en translatable">${esc(w.promptEn)}</div>
          <div class="prompt-zh translatable">${esc(w.promptZh)}</div>
          ${writingTimer()}
          <textarea class="editor" id="writingEditor" placeholder="在这里写你的作文。先花 3 分钟列提纲，再动笔……">${esc(S.writing.draft)}</textarea>
          <div class="editor-meta"><span id="wCount">${words} words</span><span>建议 140–170 词</span></div>
          <div class="subjective-actions">
            <div class="action-group">
              <button class="btn btn-primary" data-action="w-ai">${icon("spark")} AI 评分</button>
              <button class="btn" data-action="w-check">${icon("check")} 本地判分</button>
            </div>
            <div class="action-group">
              <button class="btn btn-ghost" data-action="w-reveal">${icon("eye")} 查看参考答案</button>
              <button class="btn btn-ghost" data-action="w-compare">${icon("copy")} 对比范文</button>
            </div>
          </div>
          <div class="feedback" id="wFeedback">${ui.scoreView.writing ? scoreDuoHTML("writing", S.writing.draft) : ""}</div>
        </div>
        ${ui.wRevealed ? `<div class="card answer-card">
          <div class="row-between" style="margin-bottom:6px"><h3 style="margin:0;font-size:14px">参考范文</h3><span class="tag green">已解锁</span>${w.aiGenerated ? '<span class="tag amber" style="margin-left:8px">由AI生成</span>' : ''}</div>
          ${answerTabs("w")}
          ${w.aiGenerated ? `<div class="tiny muted" style="margin-bottom:8px">本页范文译文、词汇、句型、审题结构等内容由AI生成，仅供练习参考。</div>` : ''}
          <div>${writingAnswer()}</div>
          ${ui.wCompare ? `<div class="divider"></div><div class="compare">
            <div class="col"><h4>你的作文</h4>${esc(S.writing.draft || "（还没有写）")}</div>
            <div class="col"><h4>参考范文</h4>${esc(w.model.join("\n\n"))}</div>
          </div>` : ""}
        </div>` : `<div class="card card-pad" style="margin-top:16px"><div class="empty">参考范文默认隐藏。先自己写，再点“查看参考答案”，对比差距最大。</div></div>`}
      </div>
    </div>`;
  };

  /* ---------------- translation ---------------- */

  function translationTimer() {
    return `<div class="timer-row">
      <div class="timer ${ui.timers.t.left <= 300 ? "warn" : ""}" id="tTimer">${fmt(ui.timers.t.left)}</div>
      <button class="btn btn-sm" data-action="t-toggle">${ui.timers.t.running ? icon("pause") + "暂停" : icon("play") + "开始"}</button>
      <button class="btn btn-sm btn-ghost" data-action="t-reset">${icon("refresh")}重置</button>
      <span class="tiny muted">建议 25–30 分钟</span>
    </div>`;
  }

  function translationAnswer() {
    const t = D.translation;
    if (ui.tTab === "reference") return t.reference ? `<div class="answer-body en translatable">${esc(t.reference)}</div>` : `<div class="empty">本套参考译文暂缺，可先用 AI 评分或对照中文自行修改。</div>`;
    if (ui.tTab === "simple") return t.simple ? `<div class="answer-body en translatable">${esc(t.simple)}</div>` : `<div class="empty">本套暂无简化版译文。</div>`;
    if (ui.tTab === "vocab") return `<div class="vocab-list">${t.vocab.map((v) => `<div class="vocab-item translatable"><div><div class="en">${esc(v.en)}</div><div class="zh">${esc(v.zh)}</div><div class="note">${esc(v.note)}</div></div>${favBtn(v, "翻译")}</div>`).join("")}</div>`;
    if (ui.tTab === "collocations") return t.collocations.map((p) => `<div class="pattern translatable"><div class="en">${esc(p.en)}</div><div class="zh">${esc(p.zh)}</div></div>`).join("");
    if (ui.tTab === "structures") return `<div class="answer-body">${t.structures.map((s) => `<p>· ${esc(s)}</p>`).join("")}</div>`;
    return `<div class="answer-body en translatable">${t.alternatives.map((s) => `<p>· ${esc(s)}</p>`).join("")}</div>`;
  }

  views.translation = () => {
    if (D.sourceOnly) return sourcePaperView("translation");
    const t = D.translation;
    return `
    <div class="module-head subjective-head">
      <button class="back" data-go="practice">${icon("back")}</button>
      <div><h1>翻译</h1><div class="sub">${esc(paperShortLabel())} · 汉译英 · ${t.minutes} 分钟</div></div>
      <div class="spacer"></div>
      ${modulePaperSelect("translation")}
    </div>
    <div class="work-grid translation-grid">
      <div class="writing-main">
        <div class="card prompt-card">
          <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">中文原文</h3><span class="tag amber">翻译</span></div>
          <div class="prompt-en translatable">${esc(t.promptZh)}</div>
          <div class="prompt-zh">先把每句主干找出来：谁 + 做什么 + 怎么样。不会的词换简单表达。</div>
          ${translationTimer()}
          <textarea class="editor" id="transEditor" placeholder="在这里写你的英文译文……">${esc(S.translation.draft)}</textarea>
          <div class="editor-meta"><span id="tCount">${countWords(S.translation.draft)} words</span><span>注意时态、单复数、冠词</span></div>
          <div class="subjective-actions">
            <div class="action-group">
              <button class="btn btn-primary" data-action="t-ai">${icon("spark")} AI 评分</button>
              <button class="btn" data-action="t-check">${icon("check")} 本地判分</button>
            </div>
            <div class="action-group">
              <button class="btn btn-ghost" data-action="t-reveal">${icon("eye")} 查看参考译文</button>
              <button class="btn btn-ghost" data-action="t-compare">${icon("copy")} 对比译文</button>
            </div>
          </div>
          <div class="feedback" id="tFeedback">${ui.scoreView.translation ? scoreDuoHTML("translation", S.translation.draft) : ""}</div>
        </div>
        ${ui.tRevealed ? `<div class="card answer-card">
          <div class="row-between" style="margin-bottom:6px"><h3 style="margin:0;font-size:14px">参考译文</h3><span class="tag green">已解锁</span>${t.aiGenerated ? '<span class="tag amber" style="margin-left:8px">由AI生成</span>' : ''}</div>
          ${answerTabs("t")}
          ${t.aiGenerated ? `<div class="tiny muted" style="margin-bottom:8px">本页译文、词汇、搭配、句式分析、替换表达等内容由AI生成，仅供练习参考。</div>` : ''}
          <div>${translationAnswer()}</div>
          ${ui.tCompare ? `<div class="divider"></div><div class="compare">
            <div class="col"><h4>你的译文</h4>${esc(S.translation.draft || "（还没有写）")}</div>
            <div class="col"><h4>参考译文</h4>${esc(t.reference)}</div>
          </div>` : ""}
        </div>` : `<div class="card card-pad" style="margin-top:16px"><div class="empty">参考译文默认隐藏。先自己翻，再对照，重点看主干和连接方式。</div></div>`}
      </div>
    </div>`;
  };

  /* ---------------- listening ---------------- */

  function waveBars() {
    return Array.from({ length: 56 }, (_, i) => {
      const h = 22 + Math.abs(Math.sin(i * 0.7) * 46) + (i % 5) * 3;
      return `<i style="--h:${Math.min(96, h)}%"></i>`;
    }).join("");
  }

  function listeningSectionData() {
    return D.listening.sections.find((s) => s.id === ui.listeningSection) || D.listening.sections[0];
  }

  function questionCard(q, module, doneOverride) {
    const st = module === "listening" ? S.listening : S.reading;
    const user = st.answers[q.n];
    const done = doneOverride !== undefined ? doneOverride : st.submitted;
    const marked = st.marked[q.n];
    const hasAnswer = q.answer != null && q.answer !== "";
    const isListening = module === "listening";
    const stemVisible = !isListening || (ui.showStems[q.n] !== undefined ? ui.showStems[q.n] : done);
    const opts = Object.keys(q.options).map((l) => {
      let cls = "opt";
      if (done && hasAnswer) {
        if (l === q.answer) cls += " correct";
        else if (l === user) cls += " wrong";
      } else if (!done && l === user) cls += " sel";
      return `<div class="${cls}" data-qn="${q.n}" data-letter="${l}" data-module="${module}">
        <span class="letter">${l}</span><span>${esc(q.options[l])}</span>
      </div>`;
    }).join("");
    let fb = "";
    if (done) {
      const isCorrect = hasAnswer && user === q.answer;
      const isBlank = !user;
      const fbState = !hasAnswer ? "pending" : (isBlank ? "blank" : (isCorrect ? "ok" : "bad"));
      fb = `<div class="q-explain ${fbState}">
        <div class="k">${hasAnswer ? `答案 ${q.answer} · ${isBlank ? "未作答" : (isCorrect ? "回答正确" : "回答错误")}` : "答案待核对 · 已记录你的选择（不计分）"}</div>
        ${hasAnswer ? `<div>${esc(q.explain)}</div>` : ""}
        ${q.key ? `<div class="q-key">定位：${esc(q.key)}</div>` : ""}
        ${q.vocab && q.vocab.length ? `<div class="tiny muted" style="margin-top:6px">重点：${q.vocab.map(esc).join(" · ")}</div>` : ""}
      </div>`;
    }
    return `<div class="card q-card ${done ? "submitted" : ""}">
      <div class="q-head">
        <div class="q-no">${q.n}</div>
        <div class="q-stem translatable ${stemVisible ? "" : "off"}">${esc(String(q.stem || "").trim() || `第 ${q.n} 题 · 题干待补`)}</div>
        ${isListening ? `<button class="q-eye ${stemVisible ? "on" : ""}" data-action="stem-toggle" data-qn="${q.n}" title="${stemVisible ? "隐藏题干" : "显示题干"}">${icon(stemVisible ? "eye-off" : "eye")}</button>` : ""}
        <button class="q-mark ${marked ? "on" : ""}" data-action="mark" data-qn="${q.n}" data-module="${module}">${icon("bookmark")}</button>
      </div>
      ${opts}
      ${fb}
    </div>`;
  }

  function paperState(key) {
    if (!S.paper[key]) S.paper[key] = { answers: {}, submitted: false };
    return S.paper[key];
  }

  function findPaperSection(key) {
    const [kind, id] = key.split("-");
    if (kind === "l") return D.listening.sections.find((s) => s.id === id);
    return D.reading.types.find((t) => t.id === id);
  }

  function matchingPractice(key, sec) {
    const st = paperState(key);
    const done = st.submitted;
    const correct = sec.questions.filter((q) => q.answer && st.answers[q.n] === q.answer).length;
    return `<div class="read-grid">
      <div class="card passage-card">
        <h3>${esc(sec.passageTitle)}</h3>
        <div class="by">${esc(paperShortLabel())} · 长篇匹配 · 10 题</div>
        ${sec.passage.map((p) => {
          const m = p.match(/^([A-P])\s*[\)）]\s*([\s\S]*)$/);
          return m ? `<p class="para"><b class="para-label">${m[1]}</b>${esc(m[2])}</p>` : `<p>${esc(p)}</p>`;
        }).join("")}
      </div>
      <div>
        <div class="card card-pad">
          <div class="row-between" style="margin-bottom:6px"><b style="font-size:13px">段落匹配</b><span class="tag purple">${sec.letters[0]}–${sec.letters[sec.letters.length - 1]}</span></div>
          <div class="tiny muted" style="margin-bottom:10px">为每个句子选择信息所在的段落；一段可能被选多次。</div>
          <div class="statement-list">
            ${sec.questions.map((q) => `<div class="statement">
              <div class="st-no">${q.n}</div>
              <div class="st-stem translatable">${esc(q.stem)}</div>
              <div class="pa-picker" data-paper-key="${key}" data-paper-q="${q.n}">
                <button class="pa-picker-btn" data-paper-toggle="${q.n}" ${done ? "disabled" : ""}>${st.answers[q.n] || "选择"} <span style="float:right;color:var(--muted-2)">▾</span></button>
                <div class="pa-menu">
                  ${sec.letters.map((l) => `<button data-paper-l="${l}" data-paper-q="${q.n}" data-paper-key="${key}" class="${st.answers[q.n] === l ? "sel" : ""}" ${done ? "disabled" : ""}>${l}</button>`).join("")}
                </div>
              </div>
            </div>`).join("")}
          </div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            ${done
              ? `<span class="tag ${correct === sec.questions.length ? "green" : "amber"}">${correct}/${sec.questions.length} 正确</span><button class="btn btn-sm" data-paper-reset="${key}">${icon("refresh")} 再做一次</button>`
              : `<button class="btn btn-primary" data-paper-submit="${key}">${icon("check")} 统一提交批改</button>`}
          </div>
        </div>
        ${done ? `<div class="card card-pad" style="margin-top:12px">
          <div class="tiny muted" style="margin-bottom:8px">逐题反馈</div>
          ${sec.questions.map((q) => {
            const u = st.answers[q.n];
            const ok = !!q.answer && u === q.answer;
            return `<div class="pa-fb ${q.answer ? (ok ? "ok" : "bad") : ""}">
              <div class="row-between"><b>${q.n}. ${q.answer ? (ok ? "正确" : "错误") : "已记录"}</b><span class="tiny">你的 ${esc(u || "—")}${q.answer ? ` · 正确 ${esc(q.answer)}` : ""}</span></div>
              ${q.answer ? `<div class="tiny muted" style="margin-top:2px">${esc(q.explain || "")}</div>` : ""}
            </div>`;
          }).join("")}
        </div>` : ""}
      </div>
    </div>`;
  }

  function bankedPractice(key, sec) {
    const st = paperState(key);
    const done = st.submitted;
    const correct = sec.questions.filter((q) => q.answer && st.answers[q.n] === q.answer).length;
    return `<div class="read-grid">
      <div class="card passage-card">
        <h3>${esc(sec.passageTitle)}</h3>
        <div class="by">${esc(paperShortLabel())} · 选词填空 · 10 题 · 15 选 10</div>
        ${sec.passage.map((p) => `<p>${esc(p).replace(/__(\d+)__/g, (m, n) => `<b class="blank">${n}</b>`)}</p>`).join("")}
      </div>
      <div>
        <div class="card card-pad">
          <div class="row-between" style="margin-bottom:10px"><b style="font-size:13px">Word Bank</b><span class="tag purple">15 选 10</span></div>
          <div class="word-bank">${sec.bank.map((b) => `<span><b>${b.l}</b> ${esc(b.w)}</span>`).join("")}</div>
          <div class="pa-grid" style="margin-top:14px">
            ${sec.questions.map((q) => `<div class="pa-row">
              <span class="pa-n">${q.n}</span>
              <div class="pa-picker" data-paper-key="${key}" data-paper-q="${q.n}">
                <button class="pa-picker-btn" data-paper-toggle="${q.n}" ${done ? "disabled" : ""}>${st.answers[q.n] || "选择"} <span style="float:right;color:var(--muted-2)">▾</span></button>
                <div class="pa-menu">
                  ${sec.bank.map((b) => `<button data-paper-l="${b.l}" data-paper-q="${q.n}" data-paper-key="${key}" class="${st.answers[q.n] === b.l ? "sel" : ""}" ${done ? "disabled" : ""}>${b.l}</button>`).join("")}
                </div>
              </div>
            </div>`).join("")}
          </div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            ${done
              ? `<span class="tag ${correct === sec.questions.length ? "green" : "amber"}">${correct}/${sec.questions.length} 正确</span><button class="btn btn-sm" data-paper-reset="${key}">${icon("refresh")} 再做一次</button>`
              : `<button class="btn btn-primary" data-paper-submit="${key}">${icon("check")} 统一提交批改</button>`}
          </div>
        </div>
        ${done ? `<div class="card card-pad" style="margin-top:12px">
          <div class="tiny muted" style="margin-bottom:8px">逐题反馈</div>
          ${sec.questions.map((q) => {
            const u = st.answers[q.n];
            const ua = sec.bank.find((b) => b.l === u);
            const ca = sec.bank.find((b) => b.l === q.answer);
            const ok = !!q.answer && u === q.answer;
            return `<div class="pa-fb ${q.answer ? (ok ? "ok" : "bad") : ""}">
              <div class="row-between"><b>${q.n}. ${q.answer ? (ok ? "正确" : "错误") : "已记录"}</b><span class="tiny">你的 ${esc(u || "—")}${q.answer ? ` · 正确 ${esc(q.answer)} ${ca ? esc(ca.w) : ""}` : ""}</span></div>
              ${q.answer ? `<div class="tiny muted" style="margin-top:2px">${esc(q.explain || "")}</div>` : ""}
            </div>`;
          }).join("")}
        </div>` : ""}
      </div>
    </div>`;
  }

  function paperPractice(key, sec, module) {
    const st = paperState(key);
    const done = st.submitted;
    const correct = sec.questions.filter((q) => q.answer && st.answers[q.n] === q.answer).length;
    return `<div class="paper-practice">
      <div class="paper-stack">
        ${sec.pages.map((n) => `<img src="assets/paper-2026-06-1/page-${String(n).padStart(2, "0")}.webp" alt="试卷第 ${n} 页" loading="lazy">`).join("")}
      </div>
      <div>
        <div class="card card-pad">
          <div class="row-between" style="margin-bottom:6px"><b style="font-size:13px">${esc(sec.title)}</b><span class="tag purple">题型练习</span></div>
          <div class="tiny muted" style="margin-bottom:12px">${esc(sec.note || "")}</div>
          <div class="pa-grid">
            ${sec.questions.map((q) => {
              const user = st.answers[q.n];
              const opts = sec.letters.length > 4
                ? `<select class="pa-select" data-paper-select="${q.n}" data-paper-key="${key}" ${done ? "disabled" : ""}><option value="">—</option>${sec.letters.map((l) => `<option ${user === l ? "selected" : ""}>${l}</option>`).join("")}</select>`
                : sec.letters.map((l) => {
                    let cls = "pa-opt";
                    if (done) {
                      if (l === q.answer) cls += " correct";
                      else if (l === user) cls += " wrong";
                    } else if (l === user) cls += " sel";
                    return `<button class="${cls}" data-paper-l="${l}" data-paper-q="${q.n}" data-paper-key="${key}" ${done ? "disabled" : ""}>${l}</button>`;
                  }).join("");
              return `<div class="pa-row"><span class="pa-n">${q.n}</span><div class="pa-opts">${opts}</div></div>`;
            }).join("")}
          </div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            ${done
              ? `<span class="tag ${correct === sec.questions.length ? "green" : "amber"}">${correct}/${sec.questions.length} 正确</span><button class="btn btn-sm" data-paper-reset="${key}">${icon("refresh")} 再做一次</button>`
              : `<button class="btn btn-primary" data-paper-submit="${key}">${icon("check")} 统一提交批改</button>`}
          </div>
        </div>
        ${done ? `<div class="card card-pad" style="margin-top:12px">
          <div class="tiny muted" style="margin-bottom:8px">逐题反馈</div>
          ${sec.questions.map((q) => {
            const u = st.answers[q.n];
            const ok = !!q.answer && u === q.answer;
            return `<div class="pa-fb ${q.answer ? (ok ? "ok" : "bad") : ""}">
              <div class="row-between"><b>${q.n}. ${q.answer ? (ok ? "正确" : "错误") : "已记录"}</b><span class="tiny">你的 ${esc(u || "—")}${q.answer ? ` · 正确 ${esc(q.answer)}` : ""}</span></div>
              ${q.answer ? `<div class="tiny muted" style="margin-top:2px">${esc(q.explain || "")}</div>` : ""}
            </div>`;
          }).join("")}
        </div>` : ""}
      </div>
    </div>`;
  }

  function listenSetTabs() {
    return "";
  }

  function extraState(id) {
    S.extraListenSets = S.extraListenSets || {};
    if (!S.extraListenSets[id]) S.extraListenSets[id] = { answers: {}, submitted: false };
    return S.extraListenSets[id];
  }

  function extraListeningView() {
    const sets = window.CET4_EXTRA_LISTENING || [];
    if (isPublicBuild) return `<div class="empty">公开版未包含额外听力原卷音视频。</div>`;
    if (!sets.length) return `<div class="empty">额外听力套卷未加载。</div>`;
    const set = sets.find((s) => s.id === ui.extraListenId) || sets[0];
    const st = extraState(set.id);
    const done = st.submitted;
    const correct = set.questions.filter((q) => q.answer && st.answers[q.n] === q.answer).length;
    const setTabs = sets.length > 1 ? `<div class="tabs" style="margin-bottom:14px;flex-wrap:wrap">${sets.map((s) => `<button class="tab ${set.id === s.id ? "active" : ""}" data-action="l-extra-set" data-id="${s.id}">${esc(s.title)}</button>`).join("")}</div>` : "";
    return `<div class="module-head">
      <button class="back" data-go="practice">${icon("back")}</button>
      <div><h1>听力</h1><div class="sub">${esc(set.title)} · 25 题</div></div>
      <div class="spacer"></div>
      <span class="chip">${icon("headphone")} ${Object.keys(st.answers).length}/25 已答</span>
    </div>
    ${listenSetTabs()}
    ${setTabs}
    <div class="paper-practice">
      <div class="paper-stack">${set.pages.map((n) => `<img src="${set.imgDir}page-${String(n).padStart(2, "0")}.webp" alt="试卷第 ${n} 页" loading="lazy">`).join("")}</div>
      <div>
        <div class="card card-pad">
          <audio id="extraAudio" controls preload="metadata" src="${resolveAudio(set.audio)}" style="width:100%;margin-bottom:10px"></audio>
          <div class="tiny muted" style="margin-bottom:12px">${esc(set.note)}</div>
          <div class="pa-grid">
            ${set.questions.map((q) => `<div class="pa-row"><span class="pa-n">${q.n}</span><div class="pa-opts">${set.letters.map((l) => `<button class="pa-opt ${st.answers[q.n] === l ? "sel" : ""}" data-extra-l="${l}" data-extra-q="${q.n}" ${done ? "disabled" : ""}>${l}</button>`).join("")}</div></div>`).join("")}
          </div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            ${done ? `<span class="tag ${correct === 25 ? "green" : "amber"}">${correct}/25 正确</span><button class="btn btn-sm" data-extra-reset>${icon("refresh")} 再做一次</button>` : `<button class="btn btn-primary" data-extra-submit>${icon("check")} 统一提交批改</button>`}
          </div>
        </div>
        ${done ? `<div class="card card-pad" style="margin-top:12px"><div class="tiny muted" style="margin-bottom:8px">逐题反馈</div>${set.questions.map((q) => `<div class="pa-fb ${st.answers[q.n] === q.answer ? "ok" : "bad"}"><div class="row-between"><b>${q.n}. ${st.answers[q.n] === q.answer ? "正确" : "错误"}</b><span class="tiny">你的 ${esc(st.answers[q.n] || "—")} · 正确 ${q.answer}</span></div></div>`).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  views.listening = () => {
    if (D.sourceOnly) return sourcePaperView("listening");
    if (ui.listenSet === "2") return extraListeningView();
    const sec = listeningSectionData();
    const answered = sec.questions ? sec.questions.filter((q) => S.listening.answers[q.n]).length : 0;
    const secCorrect = sec.questions ? sec.questions.filter((q) => q.answer && S.listening.answers[q.n] === q.answer).length : 0;
    const secDone = !!S.listening.submittedSec[sec.id];
    return `
    <div class="module-head">
      <button class="back" data-go="practice">${icon("back")}</button>
      <div><h1>听力</h1><div class="sub">${esc(paperShortLabel())} · ${audioEnabled ? "音频为真实真题" : "公开版文本题库"}</div></div>
      <div class="spacer"></div>
      ${modulePaperSelect("listening")}
      <span class="chip">${icon("headphone")} ${answered}/${sec.questions ? sec.questions.length : 0} 已答</span>
    </div>

    ${listenSetTabs()}

    ${audioEnabled ? `<div class="player">
      <div class="player-top">
        <button class="play-btn" data-action="audio-toggle" id="playBtn">${icon(audio.paused ? "play" : "pause")}</button>
        <div class="player-info" style="flex:0 0 auto;max-width:210px">
          <div class="t">${esc(paperShortLabel())}</div>
          <div class="s">真实真题音频 · 可拖动进度</div>
        </div>
        <div class="wave" id="wave">${waveBars()}</div>
        <div class="time"><span id="curTime">0:00</span> / <span id="durTime">--:--</span></div>
      </div>
      <div class="player-controls">
        <button class="btn btn-sm btn-ghost" data-action="audio-back">−15s</button>
        <button class="btn btn-sm btn-ghost" data-action="audio-fwd">+15s</button>
        <div class="speeds">${[0.75, 1, 1.25, 1.5, 2].map((r) => `<button class="${ui.rate === r ? "active" : ""}" data-rate="${r}">${r}×</button>`).join("")}</div>
        <button class="btn btn-sm ${ui.repeat ? "btn-primary" : "btn-ghost"}" data-action="audio-repeat" title="复读">${icon("repeat")}</button>
        <div class="vol">${icon("volume")}<input type="range" id="volRange" min="0" max="1" step="0.05" value="${audio.volume}"></div>
      </div>
    </div>` : `<div class="card card-pad" style="margin-bottom:14px"><div class="tiny muted">公开版仅提供题库文字与听力原文，不含原始听力音频；原卷音频请在本地资料目录查看。</div></div>`}

    <div class="tabs" style="margin-bottom:14px">
      ${D.listening.sections.map((s) => `<button class="tab ${ui.listeningSection === s.id ? "active" : ""}" data-action="l-sec" data-sec="${s.id}">${esc(s.title)}${S.listening.submittedSec[s.id] ? " · 已做" : ""}</button>`).join("")}
    </div>

    ${sec.available ? (sec.mode === "paper" ? paperPractice("l-" + sec.id, sec, "listening") : `
      <div class="row-between" style="margin-bottom:8px">
        <div><div style="margin-bottom:4px"><span class="tag purple">考场模式</span></div><div class="tiny muted">题干默认隐藏，点每题右上角的眼睛显示。</div></div>
        <button class="btn btn-sm" data-action="l-transcript">${icon("file")} ${ui.showTranscript ? "收起原文" : "查看听力原文"}</button>
      </div>
      ${(sec.note || D.listening.note) ? `<div class="tiny muted" style="margin-bottom:10px">${esc(sec.note || D.listening.note)}</div>` : ""}
      ${secDone ? `<div class="card card-pad" style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span class="small">本节已提交 · <b style="color:var(--green)">${secCorrect}/${sec.questions.length}</b> 正确</span><button class="btn btn-sm" data-action="l-reset">${icon("refresh")} 再做一次</button></div>` : ""}
      ${ui.showTranscript && sec.transcript && sec.transcript.length ? `<div class="card card-pad" style="margin-bottom:12px"><div class="row-between" style="margin-bottom:8px"><b style="font-size:13px">听力原文</b><span class="tag amber">由AI生成</span></div>${sec.transcript.map((t) => `<div class="transcript"><h4>${esc(t.title)} · ${esc(t.zhTitle)}</h4><p class="translatable">${esc(t.text)}</p><div class="zh">${esc(t.zh)}</div></div>`).join("")}</div>` : ""}
      <div class="q-list">${sec.questions.map((q) => questionCard(q, "listening", secDone)).join("")}</div>
      <div class="row" style="margin-top:14px">
        <button class="btn btn-primary btn-lg" data-action="l-submit">${icon("check")} 统一提交批改</button>
        ${secDone ? `<button class="btn" data-action="l-reset">${icon("refresh")} 再做一次</button>` : ""}
      </div>
    `) : `<div class="empty">该部分暂未开放。</div>`}
    `;
  };

  /* ---------------- reading ---------------- */

  function readingTypeData() {
    return D.reading.types.find((t) => t.id === ui.readingType) || D.reading.types[0];
  }

  function readingTypeSubmitted(type) {
    if (!type) return false;
    if (type.id === "banked" || type.id === "matching") return !!paperState("r-" + type.id).submitted;
    return !!S.reading.submittedTypes[type.id];
  }

  views.reading = () => {
    if (D.sourceOnly) return sourcePaperView("reading");
    const type = readingTypeData();
    const typeAnswered = (type.id === "banked" || type.id === "matching")
      ? Object.keys(paperState("r-" + type.id).answers).length
      : (type.questions || []).filter((q) => S.reading.answers[q.n]).length;
    const typeDone = readingTypeSubmitted(type);
    return `
    <div class="module-head">
      <button class="back" data-go="practice">${icon("back")}</button>
      <div><h1>阅读</h1><div class="sub">${esc(paperShortLabel())} · ${esc(type.title)} · ${type.questions ? type.questions.length : 0} 题</div></div>
      <div class="spacer"></div>
      ${modulePaperSelect("reading")}
      <span class="chip">${icon("book")} ${typeAnswered}/${type.questions ? type.questions.length : 0} 已答</span>
    </div>
    <div class="tabs" style="margin-bottom:14px">
      ${D.reading.types.map((t) => `<button class="tab ${ui.readingType === t.id ? "active" : ""}" data-action="r-type" data-type="${t.id}">${esc(t.title)}${readingTypeSubmitted(t) ? " · 已做" : ""}</button>`).join("")}
    </div>
    ${type.mode === "text" && type.bank ? bankedPractice("r-" + type.id, type) : type.mode === "text" && type.passage ? matchingPractice("r-" + type.id, type) : type.mode === "paper" ? paperPractice("r-" + type.id, type, "reading") : type.available ? `
      <div class="read-grid">
        <div class="card passage-card">
          <h3 class="translatable">${esc(type.passageTitle)}</h3>
          <div class="by">${esc(paperShortLabel())} · ${esc(type.subtitle)} · 约 6 分钟</div>
          ${type.paragraphs.map((p) => `<p class="translatable">${esc(p)}</p>`).join("")}
        </div>
        <div>
          <div class="row-between" style="margin-bottom:10px">
            ${D.reading.note ? `<div class="tiny muted">${esc(D.reading.note)}</div>` : ""}
          </div>
          <div class="read-questions">${type.questions.map((q) => questionCard(q, "reading", typeDone)).join("")}</div>
          <div class="row" style="margin-top:14px">
            <button class="btn btn-primary btn-lg" data-action="r-submit">${icon("check")} 统一提交批改</button>
            ${typeDone ? `<button class="btn" data-action="r-reset">${icon("refresh")} 再做一次</button>` : ""}
          </div>
        </div>
      </div>
    ` : `<div class="empty">该题型暂未开放。</div>`}
    `;
  };

  /* ---------------- translate assistant ---------------- */

  views.translate = () => `
    <div class="page-head"><div><h1 class="page-title">智能翻译</h1><div class="page-sub">支持英译中、中译英；在任意题干、文章、答案中划选文本，也可以直接在这里粘贴。</div></div></div>
    <div class="translate-grid">
      <div class="card tr-box">
        <div class="row-between" style="margin-bottom:8px"><span class="tiny muted">输入文本</span><span class="lang-pill" id="trInputLang">自动识别</span></div>
        <textarea class="editor" id="trInput" placeholder="粘贴英文或中文，例如：The rapid development of technology has changed our campus."></textarea>
        <div class="tr-meta">
          <button class="btn btn-primary" data-action="tr-run">${icon("globe")} 翻译</button>
          <button class="btn btn-ghost" data-action="tr-clear">清空</button>
          <span class="tiny muted" id="trCount">0 字符</span>
        </div>
        <div class="history" id="trHistory">${renderHistory()}</div>
      </div>
      <div class="card tr-box">
        <div class="row-between" style="margin-bottom:8px"><span class="tiny muted">翻译结果</span><div class="row" style="gap:6px"><button class="btn btn-sm" data-action="tr-save">${icon("bookmark")}收藏</button><button class="btn btn-sm" data-action="tr-copy-result">${icon("copy")}复制</button></div></div>
        <div class="tr-out empty" id="trResult">翻译结果会显示在这里。划词翻译会就近弹出，不打断当前练习；也可在弹窗里点“侧栏”打开完整翻译。</div>
        <div class="divider"></div>
        <div class="tiny muted" style="line-height:1.9">单词会优先匹配本地四级词表；句子调用 MyMemory 实时翻译。断网时自动退回本地词表，并标注“离线释义”。</div>
      </div>
    </div>`;

  function renderHistory() {
    if (!ui.trHistory.length) return `<div class="tiny muted">最近翻译会出现在这里。</div>`;
    return ui.trHistory.slice(0, 6).map((h, i) => `<div class="history-item" data-action="tr-history" data-i="${i}">${esc(h.src.slice(0, 60))}${h.src.length > 60 ? "…" : ""}</div>`).join("");
  }

  /* ---------------- mistakes ---------------- */

  views.mistakes = () => {
    const list = S.mistakes.filter((m) => ui.mistakeFilter === "all" || m.module === ui.mistakeFilter);
    return `
    <div class="page-head"><div><h1 class="page-title">错题本</h1><div class="page-sub">提交后自动收录，按板块筛选，支持标记已掌握。</div></div><span class="chip">${S.mistakes.length} 道错题</span></div>
    <div class="filter-row">
      ${[["all", "全部"], ["listening", "听力"], ["reading", "阅读"]].map(([k, l]) => `<button class="chip ${ui.mistakeFilter === k ? "active" : ""}" data-action="m-filter" data-f="${k}">${l}</button>`).join("")}
    </div>
    ${list.length ? list.map((m) => {
      const type = mistakeTypeLabel(m.module, m.n);
      const rawStem = String(m.stem || "").trim();
      const genericStem = !rawStem || /^第\s*\d+\s*题/.test(rawStem) || /听力第\s*\d+\s*题/.test(rawStem);
      const source = String(m.source || "").replace(/\s*·\s*试卷模式/g, "").trim();
      let stemText = genericStem ? "题目原文未记录" : rawStem;
      if (genericStem && sourceMatchesCurrentPaper(source)) {
        const recovered = paperQuestionStem(m.module, m.n);
        if (recovered) stemText = recovered;
      }
      return `<div class="card mistake">
      <div class="top"><div><div class="mtype">${type}</div><div class="stem translatable">${esc(stemText)}</div><div class="meta">${source ? esc(source) + " · " : ""}第 ${m.n} 题</div></div><span class="tag red">错题</span></div>
      <div class="ans">你的答案 <b class="r">${esc(m.your || "—")}</b> · 正确答案 <b class="g">${esc(m.correct)}</b></div>
      ${m.explain ? `<div class="q-explain" style="margin-top:8px"><div>${esc(m.explain)}</div></div>` : ""}
      <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn btn-sm" data-action="m-retry" data-module="${m.module}">重新练习</button><button class="btn btn-sm btn-ghost" data-action="m-master" data-id="${esc(m.id)}">标记已掌握</button><button class="btn btn-sm btn-ghost m-del" data-action="m-delete" data-id="${esc(m.id)}">${icon("trash")} 删除</button></div>
    </div>`;
    }).join("") : `<div class="empty">还没有错题。完成听力或阅读的统一提交后，错题会自动进来。</div>`}
    `;
  };

  /* ---------------- vocabulary ---------------- */

  function vocabType(text) {
    const s = String(text || "").trim();
    if (!s) return "word";
    const words = s.split(/\s+/).filter(Boolean).length;
    const stops = (s.match(/[.!?。！？]/g) || []).length;
    if (s.length > 120 || stops >= 2) return "paragraph";
    if (words <= 4 && !stops) return "word";
    return "sentence";
  }

  views.vocab = () => {
    const q = ui.vocabQuery.toLowerCase();
    const source = ["all", "写作", "翻译", "听力", "阅读"].includes(ui.vocabFilter) ? ui.vocabFilter : "all";
    const type = ["all", "word", "sentence", "paragraph"].includes(ui.vocabType) ? ui.vocabType : "all";
    const list = S.vocab.filter((v) => {
      const okQ = !q || v.en.toLowerCase().includes(q) || String(v.zh).includes(ui.vocabQuery);
      const okF = source === "all" || v.src === source;
      const okT = type === "all" || (v.type || vocabType(v.en)) === type;
      return okQ && okF && okT;
    });
    return `
    <div class="page-head"><div><h1 class="page-title">表达积累</h1><div class="page-sub">收藏写作、翻译、听力、阅读里的高分表达，考前只看这一页。</div></div>
      <button class="btn btn-primary" data-action="v-add">${icon("plus")} 手动添加</button></div>
    <div class="vocab-filters">
      <div class="row" style="background:rgba(255,255,255,.04);border:1px solid var(--line-soft);border-radius:10px;padding:6px 10px;gap:6px;min-width:240px;flex:1 1 260px">${icon("search")}<input id="vocabSearch" placeholder="搜索表达…" value="${esc(ui.vocabQuery)}" style="background:none;border:none;outline:none;font-size:12px;width:100%"></div>
      <div class="filter-group"><span class="filter-label">板块</span>${[["all", "全部"], ["写作", "写作"], ["翻译", "翻译"], ["听力", "听力"], ["阅读", "阅读"]].map(([k, l]) => `<button class="chip ${source === k ? "active" : ""}" data-action="v-filter" data-f="${k}">${l}</button>`).join("")}</div>
      <div class="filter-group"><span class="filter-label">类型</span>${[["all", "全部"], ["word", "词"], ["sentence", "句"], ["paragraph", "段"]].map(([k, l]) => `<button class="chip ${type === k ? "active" : ""}" data-action="v-type" data-f="${k}">${l}</button>`).join("")}</div>
    </div>
    ${list.length ? `<div class="vocab-grid">${list.map((v) => `<div class="vocab-card">
      <div class="row-between"><div class="en translatable">${esc(v.en)}</div><button class="fav" data-action="v-del" data-en="${esc(v.en)}" title="删除">${icon("trash")}</button></div>
      <div class="zh">${esc(v.zh)}</div>
      ${v.note ? `<div class="src">${esc(v.note)}</div>` : ""}
      <div class="src">来源：${esc(v.src || "手动")}</div>
    </div>`).join("")}</div>` : `<div class="empty">表达本还是空的。在写作范文、翻译参考或划词翻译里点书签图标即可收藏。</div>`}
    `;
  };

  /* ---------------- report ---------------- */

  function planDaysLeft() {
    const raw = S.settings.examDate;
    if (!raw) return null;
    const ms = new Date(raw).getTime() - Date.now();
    if (Number.isNaN(ms)) return null;
    return Math.max(0, Math.ceil(ms / 86400000));
  }

  function planDateInfo(offset) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      date,
      label: `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`,
      weekday: "周" + "日一二三四五六"[d.getDay()]
    };
  }

  function moduleReadiness() {
    const bm = S.stats.byModule || {};
    const acc = (m) => (m && m.t ? m.c / m.t : 0);
    const vol = (m) => (m && m.n ? Math.min(1, m.n / 5) : 0);
    return [
      { key: "listening", zh: "听力", value: acc(bm.listening) },
      { key: "reading", zh: "阅读", value: acc(bm.reading) },
      { key: "writing", zh: "写作", value: vol(bm.writing) },
      { key: "translation", zh: "翻译", value: vol(bm.translation) }
    ].sort((a, b) => a.value - b.value);
  }

  function planShortDays(daysLeft = planDaysLeft()) {
    if (daysLeft == null) return 7;
    if (daysLeft <= 0) return 7;
    return Math.max(1, Math.min(7, daysLeft));
  }

  function buildLongTermPhases(daysLeft = planDaysLeft(), weak = moduleReadiness()) {
    const a = (weak[0] && weak[0].zh) || "听力";
    const b = (weak[1] && weak[1].zh) || "阅读";
    if (daysLeft != null && daysLeft <= 0) {
      return [{ name: "复盘期", range: "考后 1 周", goal: "复盘错题和写作/翻译模板，保留手感，准备下一场考试。" }];
    }
    if (daysLeft != null && daysLeft <= 7) {
      return [{ name: "冲刺期", range: `最后 ${Math.max(1, daysLeft)} 天`, goal: `只做 ${a} 错题、写作/翻译模板和 1 次限时模考，不再开新题。` }];
    }
    if (daysLeft != null && daysLeft <= 21) {
      const first = Math.max(1, daysLeft - 7);
      return [
        { name: "强化期", range: `前 ${first} 天`, goal: `补 ${a} 和 ${b}，完成 2 次单模块限时训练。` },
        { name: "冲刺期", range: "最后 7 天", goal: "错题复盘 + 2 次全真模考，固定写作/翻译模板。" }
      ];
    }
    if (daysLeft != null && daysLeft <= 60) {
      const base = Math.max(1, Math.round(daysLeft * 0.4));
      const strengthen = Math.max(1, Math.round(daysLeft * 0.35));
      const sprint = Math.max(1, daysLeft - base - strengthen);
      return [
        { name: "基础期", range: `第 1–${base} 天`, goal: `恢复词汇和长难句，主攻 ${a} 的基础题型。` },
        { name: "强化期", range: `第 ${base + 1}–${base + strengthen} 天`, goal: `${a}/${b} 专项训练，每周至少 1 次写作或翻译输出。` },
        { name: "冲刺期", range: `最后 ${sprint} 天`, goal: "全真模考、错题回炉、写作/翻译模板固化。" }
      ];
    }
    if (daysLeft != null) {
      const p1 = Math.max(1, Math.round(daysLeft * 0.3));
      const p2 = Math.max(1, Math.round(daysLeft * 0.25));
      const p3 = Math.max(1, Math.round(daysLeft * 0.25));
      const p4 = Math.max(1, daysLeft - p1 - p2 - p3);
      return [
        { name: "基础期", range: `第 1–${p1} 天`, goal: `词汇、长难句和 ${a} 基础题型，先把正确率拉起来。` },
        { name: "专项期", range: `第 ${p1 + 1}–${p1 + p2} 天`, goal: `${a}/${b} 分题型突破，整理定位句和同义替换。` },
        { name: "真题期", range: `第 ${p1 + p2 + 1}–${p1 + p2 + p3} 天`, goal: "按套卷做真题，写作/翻译每周各 2 篇。" },
        { name: "冲刺期", range: `最后 ${p4} 天`, goal: "全真模考、错题复盘、模板和表达最后收口。" }
      ];
    }
    return [
      { name: "基础期", range: "第 1–2 周", goal: `恢复词汇和长难句，主攻 ${a} 基础题型。` },
      { name: "强化期", range: "第 3–4 周", goal: `${a}/${b} 专项训练，每周至少 1 次写作或翻译输出。` },
      { name: "冲刺期", range: "最后 1 周", goal: "全真模考、错题回炉，固定写作/翻译模板。" }
    ];
  }

  function buildLocalPlan() {
    const daysLeft = planDaysLeft();
    const shortDays = planShortDays(daysLeft);
    const weak = moduleReadiness();
    const a = weak[0], b = weak[1];
    const tasks = {
      listening: ["听力 Section A 精听 1 组，逐句听写错题", "复盘 5 道错题，标出同义替换"],
      reading: ["仔细阅读 2 篇，限时 20 分钟", "整理 5 个定位句和干扰项"],
      writing: ["写 1 篇作文提纲 + 120–180 词正文", "对照范文修改 1 遍，重点看结构"],
      translation: ["翻译 1 段真题，限时 25 分钟", "对照参考译文，整理 5 个固定搭配"]
    };
    const templates = [
      { focus: `${a.zh}基础`, minutes: 60, tasks: [...tasks[a.key], "把 3 道错题加入错题本"] },
      { focus: `${b.zh}强化`, minutes: 60, tasks: [...tasks[b.key], "先复习昨天的错题再开始"] },
      { focus: "写作 + 翻译", minutes: 75, tasks: ["写 1 篇作文，先列提纲再动笔", "翻译 1 段真题，限时 25 分钟", "对照参考范文和译文各改 1 遍"] },
      { focus: "听力 + 阅读", minutes: 70, tasks: ["听力 Section B/C 各 1 组", "仔细阅读 2 篇，限时 20 分钟", "整理 5 个高频表达"] },
      { focus: `${a.zh} / ${b.zh} 混合`, minutes: 65, tasks: [...tasks[a.key].slice(0, 1), ...tasks[b.key].slice(0, 1), "复盘本周错题"] },
      { focus: "全真模考", minutes: 125, tasks: ["完成一次 125 分钟全真模考", "交卷后只看错题和写作/翻译反馈"] },
      { focus: "错题复盘", minutes: 45, tasks: ["整理本周错题，按题型分类", "背 10 个高频表达", "写下下周 3 个可执行目标"] }
    ];
    let picked;
    if (shortDays >= 7) picked = templates;
    else if (shortDays >= 5) picked = [templates[0], templates[1], templates[2], templates[3], templates[5], templates[6]].slice(0, shortDays);
    else if (shortDays >= 4) picked = [templates[0], templates[1], templates[2], templates[6]];
    else if (shortDays === 3) picked = [templates[0], templates[2], templates[6]];
    else if (shortDays === 2) picked = [templates[2], templates[6]];
    else picked = [templates[6]];
    const days = picked.map((d, i) => ({ ...planDateInfo(i), ...d }));
    return {
      source: "local",
      summary: `${daysLeft == null ? "先按 7 天安排" : daysLeft <= 0 ? "考试日期已到/已过，先做复盘" : `剩余 ${daysLeft} 天`}：长期分阶段推进，近期 ${shortDays} 天优先补 ${a.zh} 和 ${b.zh}。`,
      focus: [a.zh, b.zh],
      longTerm: buildLongTermPhases(daysLeft, weak),
      shortDays,
      daysLeftAtCreation: daysLeft,
      days,
      createdAt: Date.now()
    };
  }

  function planCardHTML() {
    const p = S.plan;
    const daysLeft = planDaysLeft();
    const busy = ui.planBusy;
    const sourceTag = p && p.source === "ai" ? "AI 制定" : "本地模板";
    const aiLabel = p ? "重新用 AI 制定" : "AI 制定计划";
    let content;
    if (busy) {
      content = `<div class="plan-loading"><span class="ai-spinner"></span><div><b>AI 正在制定计划</b><span>正在读取你的目标分数、剩余天数和练习数据……</span></div></div>`;
    } else if (ui.planError) {
      content = `<div class="plan-error"><b>这次生成没有完成</b><span>${esc(ui.planError)}</span><button class="btn btn-sm" data-action="plan-local">先用本地计划</button></div>`;
    } else if (p && Array.isArray(p.days) && p.days.length) {
      const longTerm = Array.isArray(p.longTerm) && p.longTerm.length ? p.longTerm : buildLongTermPhases(p.daysLeftAtCreation == null ? daysLeft : p.daysLeftAtCreation);
      const shortDays = p.shortDays || p.days.length;
      content = `<div class="plan-meta">
        <span>${daysLeft == null ? "考试时间未设置" : daysLeft <= 0 ? "考试日期已到/已过" : `<b>${daysLeft}</b> 天后考试`}</span>
        <span>目标 <b>${esc(S.settings.target)}</b>+</span>
        <span>重点 <b>${esc((p.focus || []).join(" / ") || "均衡")}</b></span>
        <span class="tag ${p.source === "ai" ? "purple" : "green"}">${sourceTag}</span>
      </div>
      <div class="plan-summary">${esc(p.summary || "")}</div>
      <div class="plan-longterm">
        <div class="plan-section-head"><b>长期规划</b><span>从现在到考试 · 分阶段推进</span></div>
        <div class="plan-phases">${longTerm.map((x, i) => `<div class="plan-phase">
          <div class="plan-phase-top"><b>${String(i + 1).padStart(2, "0")}</b><span>${esc(x.name || "阶段")}</span></div>
          <em>${esc(x.range || "")}</em>
          <p>${esc(x.goal || "")}</p>
        </div>`).join("")}</div>
      </div>
      <div class="plan-section-head"><b>近期 ${shortDays} 天</b><span>具体到每天</span></div>
      <div class="plan-days">${p.days.map((d, i) => `<div class="plan-day ${d.date === todayKey() ? "today" : ""}">
        <div class="plan-day-top"><b>Day ${i + 1}</b><span>${esc(d.label || "")} ${esc(d.weekday || "")}</span></div>
        <div class="plan-focus">${esc(d.focus || "复习")}</div>
        <ul>${(d.tasks || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <div class="plan-min">${esc(d.minutes || 0)} 分钟</div>
      </div>`).join("")}</div>
      <div class="plan-foot">${p.createdAt ? `生成于 ${esc(new Date(p.createdAt).toLocaleDateString("zh-CN"))}` : ""} · 计划按生成时剩余天数计算，考试日期或进度变化后请重新生成。</div>`;
    } else {
      content = `<div class="plan-empty"><b>还没有备考计划</b><span>AI 会根据目标分数、剩余天数和当前练习数据，同时安排长期阶段和近期每日任务。</span><span class="tiny muted">没有配置 AI 也可以先用本地模板。</span></div>`;
    }
    return `<section class="card plan-card">
      <div class="plan-head">
        <div class="plan-head-copy"><div class="eyebrow">备考计划</div><h2>短期 + 长期怎么安排</h2><p>根据目标分数、剩余天数和练习数据生成；计划只是建议，状态不好时可以降量。</p></div>
        <div class="plan-actions">
          <button class="btn btn-sm btn-ghost plan-font-btn" type="button" data-font-open title="调整计划字号">Aa</button>
          <button class="btn btn-primary btn-sm" data-action="plan-ai" ${busy ? "disabled" : ""}>${icon("spark")} ${busy ? "生成中…" : aiLabel}</button>
          <button class="btn btn-sm" data-action="plan-local" ${busy ? "disabled" : ""}>本地生成</button>
        </div>
      </div>
      ${content}
    </section>`;
  }

  function planContext() {
    const bm = S.stats.byModule || {};
    const acc = (m) => (m && m.t ? Math.round((m.c / m.t) * 100) : null);
    return {
      today: todayKey(),
      examDate: S.settings.examDate,
      daysLeft: planDaysLeft(),
      shortDays: planShortDays(),
      target: S.settings.target,
      practiceCount: S.stats.practice,
      objectiveAccuracy: accuracy(),
      listening: { answered: (bm.listening && bm.listening.t) || 0, accuracy: acc(bm.listening) },
      reading: { answered: (bm.reading && bm.reading.t) || 0, accuracy: acc(bm.reading) },
      writing: { sessions: (bm.writing && bm.writing.n) || 0 },
      translation: { sessions: (bm.translation && bm.translation.n) || 0 },
      weakModules: moduleReadiness().slice(0, 3).map((x) => x.zh),
      recentMocks: (S.stats.mocks || []).slice(0, 3).map((m) => ({ date: m.date, score: m.score, listening: m.lc, reading: m.rc }))
    };
  }

  function buildPlanPrompt() {
    const ctx = planContext();
    const shortDays = ctx.shortDays;
    return [
      "你是大学英语四级备考教练。根据学生数据制定长期阶段规划 + 近期每日任务。",
      "计划要具体、可执行、不过量；优先补薄弱项，至少安排一天全真模考和一天错题复盘。",
      `学生数据：${JSON.stringify(ctx)}`,
      `剩余天数：${ctx.daysLeft == null ? "未设置" : ctx.daysLeft}；近期每日任务数量必须是 ${shortDays} 天。剩余不足 7 天时，把这 ${shortDays} 天全部用于最后冲刺。`,
      "请只输出一个合法 JSON 对象，不要 markdown，不要解释。longTerm 给 1–4 个阶段，覆盖从现在到考试；days 的每一天给 2–4 个任务，单日 45–90 分钟（模考日可以 125 分钟）。",
      '格式：{"summary":"一句话策略","focus":["听力","写作"],"longTerm":[{"name":"基础期","range":"第1–2周","goal":"这一阶段的目标"}],"days":[{"focus":"今日重点","minutes":60,"tasks":["具体任务1","具体任务2"]}]}'
    ].join("\n\n");
  }

  function normalizeLongTerm(raw, daysLeft) {
    const list = Array.isArray(raw) ? raw : [];
    const out = list.map((x) => ({
      name: String((x && x.name) || "阶段").slice(0, 20),
      range: String((x && x.range) || "").slice(0, 24),
      goal: String((x && x.goal) || "").slice(0, 120)
    })).filter((x) => x.goal).slice(0, 4);
    return out.length ? out : buildLongTermPhases(daysLeft);
  }

  function normalizeAiPlan(raw, model) {
    const daysLeft = planDaysLeft();
    const shortDays = planShortDays(daysLeft);
    const rawDays = raw && Array.isArray(raw.days) ? raw.days : [];
    const days = rawDays.slice(0, shortDays).map((d, i) => {
      const info = planDateInfo(i);
      const tasks = (Array.isArray(d && d.tasks) ? d.tasks : []).map((t) => String(t || "").trim()).filter(Boolean).slice(0, 4);
      return {
        ...info,
        focus: String((d && d.focus) || "复习").slice(0, 40),
        minutes: Math.max(20, Math.min(150, Number(d && d.minutes) || 60)),
        tasks
      };
    }).filter((d) => d.tasks.length);
    const required = Math.min(3, shortDays);
    if (days.length < required) throw new Error(`AI 返回的近期计划不足 ${required} 天，请重试`);
    return {
      source: "ai",
      model,
      summary: String((raw && raw.summary) || `剩余 ${daysLeft == null ? "未设置" : daysLeft} 天，先补 ${moduleReadiness()[0].zh} 和 ${moduleReadiness()[1].zh}。`).slice(0, 220),
      focus: Array.isArray(raw && raw.focus) ? raw.focus.map((x) => String(x).slice(0, 12)).slice(0, 3) : [],
      longTerm: normalizeLongTerm(raw && raw.longTerm, daysLeft),
      shortDays,
      daysLeftAtCreation: daysLeft,
      days,
      createdAt: Date.now()
    };
  }

  async function generateAiPlan() {
    if (ui.planBusy) return;
    if (!aiReady()) {
      openSettings(false);
      toast("先配置并启用 AI 接口，才能生成 AI 计划");
      return;
    }
    const cfg = aiConfig();
    ui.planBusy = true;
    ui.planError = "";
    if (ui.view === "report") render();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (cfg.key) headers.Authorization = `Bearer ${cfg.key}`;
      const res = await fetch(aiChatUrl(cfg.endpoint), {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: cfg.model,
          messages: [
            { role: "system", content: "你是大学英语四级备考教练，只返回合法 JSON，不要输出 markdown 或额外解释。" },
            { role: "user", content: buildPlanPrompt() }
          ],
          temperature: 0.3
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const detail = (await res.text()).replace(/\s+/g, " ").slice(0, 160);
        let hint = `接口返回 ${res.status}`;
        if (res.status === 401) hint = "Key 无效或填错";
        else if (res.status === 403) hint = "Key 没权限，或当前网络/IP 被服务商拒绝";
        else if (res.status === 404) hint = "接口地址或模型名不对";
        else if (res.status === 429) hint = "免费额度或频率超限";
        throw new Error(`${hint}${detail ? "：" + detail : ""}`);
      }
      const data = await res.json();
      let content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (Array.isArray(content)) content = content.map((x) => x && (x.text || x.content) || "").join("");
      if (typeof content !== "string" || !content.trim()) throw new Error("接口没有返回可读的计划内容");
      const clean = content.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
      const start = clean.indexOf("{"), end = clean.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("AI 返回内容不是 JSON，请重试");
      let parsed;
      try { parsed = JSON.parse(clean.slice(start, end + 1)); }
      catch (e) { throw new Error("AI 返回的 JSON 无法解析，请重试或换一个模型"); }
      S.plan = normalizeAiPlan(parsed, cfg.model);
      save();
      toast("AI 备考计划已生成");
    } catch (err) {
      ui.planError = err && err.name === "AbortError"
        ? "请求超时（60 秒），请检查网络或接口"
        : (err && err.message === "Failed to fetch"
          ? "无法连接接口，可能是地址错误、Key 无效或浏览器跨域被拦截"
          : (err && err.message) || "AI 计划生成失败");
    } finally {
      clearTimeout(timer);
      ui.planBusy = false;
      if (ui.view === "report") render();
    }
  }

  function generateLocalPlan() {
    ui.planError = "";
    S.plan = buildLocalPlan();
    save();
    if (ui.view === "report") render();
    toast("已生成本地备考计划");
  }

  views.report = () => {
    const bm = S.stats.byModule;
    const acc = (m) => (m.t ? Math.round((m.c / m.t) * 100) : 0);
    const cells = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const v = dayWeighted(k);
      cells.push(`<i class="${v === 0 ? "" : v === 1 ? "l1" : v <= 3 ? "l2" : v <= 5 ? "l3" : "l4"}" title="${k} · ${v} 次"></i>`);
    }
    return `
    <div class="page-head"><div><h1 class="page-title">学习报告</h1><div class="page-sub">练习量、正确率、错题趋势与模考成绩。数据只保存在本机浏览器。</div></div><button class="btn btn-sm btn-ghost" data-action="reset-data">清空学习数据</button></div>
    ${planCardHTML()}
    <div class="report-grid">
      <div class="card stat"><div class="k">${icon("grid")} 练习次数</div><div class="v">${S.stats.practice}</div><div class="d">累计提交</div></div>
      <div class="card stat"><div class="k">${icon("check")} 客观题正确率</div><div class="v">${accuracy()}<small>%</small></div><div class="d">${objectiveStats().c}/${objectiveStats().t}</div></div>
      <div class="card stat"><div class="k">${icon("flame")} 连续学习</div><div class="v">${streak()}<small>天</small></div><div class="d">今日 ${dayRaw(todayKey())} 题</div></div>
      <div class="card stat"><div class="k">${icon("trophy")} 模考次数</div><div class="v">${S.stats.mocks.length}</div><div class="d">${S.stats.mocks.filter((m) => m.score != null).length ? "最高 " + Math.max(...S.stats.mocks.filter((m) => m.score != null).map((m) => m.score)) : "还没有评分记录"}</div></div>
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card card-pad">
        <h2 style="font-size:15px;margin:0 0 14px">各板块正确率</h2>
        ${[["听力", acc(bm.listening)], ["阅读", acc(bm.reading)], ["写作", bm.writing.n ? 70 : 0], ["翻译", bm.translation.n ? 65 : 0]].map(([n, v]) => `<div class="progress-row"><span class="name">${n}</span><div class="track"><i style="width:${v}%"></i></div><span class="num">${v}%</span></div>`).join("")}
        <div class="tiny muted" style="margin-top:10px">写作/翻译为完成度估算，不是机器评分。</div>
      </div>
      <div class="card card-pad">
        <h2 style="font-size:15px;margin:0 0 6px">近 28 天学习热力</h2>
        <div class="heat">${cells.join("")}</div>
        <div class="row" style="margin-top:10px;gap:6px"><span class="tiny muted">少</span><i style="width:9px;height:9px;border-radius:2px;background:rgba(255,255,255,.06)"></i><i style="width:9px;height:9px;border-radius:2px;background:rgba(135,86,232,.25)"></i><i style="width:9px;height:9px;border-radius:2px;background:rgba(135,86,232,.45)"></i><i style="width:9px;height:9px;border-radius:2px;background:rgba(181,138,255,.7)"></i><i style="width:9px;height:9px;border-radius:2px;background:#b58aff"></i><span class="tiny muted">多</span></div>
      </div>
    </div>
    <div class="card card-pad" style="margin-top:16px">
      <div class="row-between" style="margin-bottom:10px"><h2 style="font-size:15px;margin:0">模考记录</h2><button class="btn btn-sm" data-go="mock">去模考 ${icon("arrow")}</button></div>
      ${S.stats.mocks.length ? S.stats.mocks.slice(0, 6).map((m) => `<div class="recent-item"><div class="ic" style="background:rgba(181,138,255,.12);color:#b58aff">${m.score == null ? "—" : m.score}</div><div><div class="t">${esc(m.title)}</div><div class="s">${m.date} · ${m.score == null ? "未评分（对照解析）" : `听力 ${m.lc}/25 · 阅读 ${m.rc}/30`}</div></div></div>`).join("") : `<div class="empty">还没有模考记录。完成一次模拟考试后，这里会出现分数变化。</div>`}
    </div>`;
  };

  /* ---------------- library ---------------- */

  views.library = () => {
    const sessions = LIB;
    const totalSets = LIB_SETS.length;
    const imported = window.CET4_PAPER_MANIFEST || [];
    const importedText = imported.filter((x) => x.status === "imported-text" || x.status === "complete").length;
    return `
    <div class="page-head"><div><h1 class="page-title">真题题库</h1><div class="page-sub">共 ${LIB.length} 场考试、${totalSets} 套原卷档案。每套都已接入，文字层可直接在站内搜索。</div></div>
      <span class="chip">${icon("book")} ${totalSets} 套</span>
    </div>
    <div class="lib-grid">
      ${sessions.map((s) => `<div class="card lib-card">
        <div class="row-between" style="margin-bottom:10px"><div><div class="lib-year">${s.label}</div><div class="tiny muted">${s.sets.filter((x) => x.set >= 1).length} 套 · 试卷 / 解析 / 音频</div></div><span class="tag purple">CET-4</span></div>
        ${s.sets.filter((x) => x.set >= 1).map((x) => `<div class="lib-set">
          <div class="lib-set-name">第 ${x.set} 套</div>
          <div class="lib-links">
            <button class="btn btn-sm btn-primary" data-action="lib-mock" data-id="${s.year}-${s.month}-${x.set}">${icon("play")} 模考</button>
            ${isPublicBuild ? `<span class="tag amber">原卷保留在本地资料</span>` : `<a class="btn btn-sm" href="${fileUrl(x.paper)}" target="_blank">${icon("file")} 试卷</a>`}
            ${isPublicBuild ? "" : (x.analysis ? `<a class="btn btn-sm" href="${fileUrl(x.analysis)}" target="_blank">${icon("check")} 解析</a>` : `<span class="tag amber">解析缺失</span>`)}
            ${isPublicBuild ? "" : (x.audio && x.audio.length ? `<a class="btn btn-sm" href="${fileUrl(x.audio[0])}" target="_blank">${icon("headphone")} 听力</a>` : `<span class="tag amber">音频缺失</span>`)}
          </div>
        </div>`).join("")}
      </div>`).join("")}
    </div>
    <div class="card card-pad" style="margin-top:16px">
      <div class="tiny muted" style="line-height:1.9">
        题库覆盖 2016–2026 年全部真题资料，共 <strong style="color:var(--text)">${imported.length || totalSets} 套</strong>。可在站内查看文字题目、听力音频与解析；支持自动批改的套卷会直接给出分数。
      </div>
    </div>`;
  };

  /* ---------------- mock exam ---------------- */

  function mockData() {
    return ui.mockData || D;
  }

  function mockStages(M = mockData()) {
    const sections = (M && M.mock && M.mock.sections) || [];
    const by = {};
    sections.forEach((x) => { by[x.id] = x; });
    const w = by.writing || { minutes: 30, score: 106.5 };
    const l = by.listening || { minutes: 25, score: 248.5 };
    const r = by.reading || { minutes: 40, score: 248.5 };
    const t = by.translation || { minutes: 30, score: 106.5 };
    return [
      { id: "writing", name: "Writing", zh: "写作", minutes: w.minutes, score: w.score },
      { id: "listening", name: "Listening", zh: "听力", minutes: l.minutes, score: l.score },
      { id: "reading-translation", name: "Reading & Translation", zh: "阅读 + 翻译", minutes: r.minutes + t.minutes, score: r.score + t.score }
    ];
  }

  function mockTargetIds() {
    if (ui.mockKind === "mix" && ui.mockSources) {
      return {
        writing: ui.mockSources.writing.id,
        listening: ui.mockSources.listening.id,
        reading: ui.mockSources.reading.id,
        translation: ui.mockSources.translation.id
      };
    }
    const id = ui.mockPaperId || ui.paperId;
    return { writing: id, listening: id, reading: id, translation: id };
  }

  function stateForPaper(id) {
    if (id === ui.paperId) {
      return { writing: S.writing, translation: S.translation, listening: S.listening, reading: S.reading, paper: S.paper };
    }
    return S.papers[id] || {};
  }

  function readingAnswerNumbers(st) {
    const nums = new Set();
    const add = (answers) => Object.keys(answers || {}).forEach((n) => {
      const v = Number(n);
      if (v >= 26 && v <= 55) nums.add(v);
    });
    add((st.reading || {}).answers);
    add(((st.paper || {})["r-banked"] || {}).answers);
    add(((st.paper || {})["r-matching"] || {}).answers);
    return nums;
  }

  function listeningAnswerNumbers(st) {
    return new Set(Object.keys((st.listening || {}).answers || {}).map(Number).filter((n) => n >= 1 && n <= 25));
  }

  function mockPracticeSummary() {
    const targets = mockTargetIds();
    const l = listeningAnswerNumbers(stateForPaper(targets.listening)).size;
    const r = readingAnswerNumbers(stateForPaper(targets.reading)).size;
    const w = !!(stateForPaper(targets.writing).writing || {}).draft;
    const t = !!(stateForPaper(targets.translation).translation || {}).draft;
    return { l, r, w, t };
  }

  async function loadPaperDataById(id) {
    const meta = (window.CET4_TEXT_PAPERS || []).find((p) => p.id === id);
    if (!meta) return null;
    if (id === ui.paperId) return D;
    window.CET4_PAPER_CACHE = window.CET4_PAPER_CACHE || {};
    if (!window.CET4_PAPER_CACHE["2026-06-1"] && window.CET4_DATA) window.CET4_PAPER_CACHE["2026-06-1"] = window.CET4_DATA;
    if (window.CET4_PAPER_CACHE[id]) return window.CET4_PAPER_CACHE[id];
    const data = await loadPaperScript(meta.file);
    if (data) window.CET4_PAPER_CACHE[id] = data;
    return data || null;
  }

  async function selectMockPaper(id, kind = "manual") {
    if (ui.mockBusy) return;
    ui.mockBusy = true;
    const data = await loadPaperDataById(id);
    ui.mockBusy = false;
    if (!data) { toast("套卷加载失败：" + id); return; }
    ui.mockData = data;
    ui.mockPaperId = id;
    ui.mockKind = kind;
    ui.mockSources = null;
    ui.mockResult = null;
    ui.mockNoSeed = false;
    ui.mockPinned = true;
    syncMockMeta();
    if (ui.view === "mock") render();
    const meta = (window.CET4_TEXT_PAPERS || []).find((p) => p.id === id);
    toast((kind === "random" ? "已随机抽取：" : "已切换：") + ((meta && meta.title) || data.mock.title));
  }

  async function randomFullMock() {
    const papers = (window.CET4_TEXT_PAPERS || []).slice();
    if (!papers.length) return;
    const pick = papers[Math.floor(Math.random() * papers.length)];
    await selectMockPaper(pick.id, "random");
  }

  async function randomMixMock() {
    if (ui.mockBusy) return;
    const papers = (window.CET4_TEXT_PAPERS || []).slice();
    if (papers.length < 4) return;
    for (let i = papers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [papers[i], papers[j]] = [papers[j], papers[i]];
    }
    const picks = papers.slice(0, 4);
    ui.mockBusy = true;
    const data = [];
    for (const p of picks) {
      const d = await loadPaperDataById(p.id);
      if (d) data.push({ id: p.id, title: p.title, data: d });
    }
    ui.mockBusy = false;
    if (data.length < 4) { toast("组卷失败：部分套卷未加载"); return; }
    const [w, l, r, t] = data;
    const sections = l.data.mock && l.data.mock.sections && l.data.mock.sections.length
      ? l.data.mock.sections
      : [
        { id: "writing", name: "Writing", zh: "写作", minutes: 30, score: 106.5 },
        { id: "listening", name: "Listening", zh: "听力", minutes: 25, score: 248.5 },
        { id: "reading", name: "Reading", zh: "阅读", minutes: 40, score: 248.5 },
        { id: "translation", name: "Translation", zh: "翻译", minutes: 30, score: 106.5 }
      ];
    const lk = l.data.mock && l.data.mock.keys && l.data.mock.keys.listening ? l.data.mock.keys.listening : [];
    const rk = r.data.mock && r.data.mock.keys && r.data.mock.keys.reading ? r.data.mock.keys.reading : [];
    ui.mockData = {
      sourceOnly: false,
      textDraft: !!(l.data.textDraft || r.data.textDraft),
      meta: {
        ...(D.meta || {}),
        paper: "随机自由组卷",
        paperPdf: "",
        analysisPdf: "",
        audio: (l.data.meta && l.data.meta.audio) || ""
      },
      writing: w.data.writing,
      translation: t.data.translation,
      listening: l.data.listening,
      reading: r.data.reading,
      mock: {
        title: "随机自由组卷 · 四篇拼接",
        minutes: 125,
        sections,
        keys: { listening: lk, reading: rk }
      },
      source: {}
    };
    ui.mockPaperId = null;
    ui.mockKind = "mix";
    ui.mockNoSeed = false;
    ui.mockPinned = true;
    ui.mockSources = {
      writing: { id: w.id, title: w.title },
      listening: { id: l.id, title: l.title },
      reading: { id: r.id, title: r.title },
      translation: { id: t.id, title: t.title }
    };
    ui.mockResult = null;
    syncMockMeta();
    if (ui.view === "mock") render();
    toast("已生成随机自由组卷");
  }

  function syncMockMeta() {
    if (!D) return;
    const M = mockData();
    if (!M || M.sourceOnly) return;
    const keyInfo = paperKeyInfo(M);
    ui.mockPaper = {
      paper: (M.meta && M.meta.paperPdf) || "",
      analysis: (M.meta && M.meta.analysisPdf) || "",
      title: M.mock.title,
      hasKey: !M.sourceOnly && keyInfo.valid,
      partial: keyInfo.partial,
      textMode: true,
      pages: 0,
      imgDir: ""
    };
  }

  views.mock = () => {
    syncMockMeta();
    if (ui.mock && ui.mock.paused) {
      return `<div class="exam-guide"><div class="card card-pad" style="text-align:center">
        <div class="eyebrow">考试暂停</div>
        <h2 style="margin:4px 0 8px">模拟考试已暂停</h2>
        <p>计时和听力都已停止，网站其他页面可以正常使用。继续后会从暂停位置接着考试。</p>
        <button class="btn btn-primary btn-lg" data-mock-resume-global>${icon("play")} 继续考试</button>
      </div></div>`;
    }
    if (ui.mockResult) return mockResultView();
    const M = mockData();
    if (M.sourceOnly) return sourcePaperView("mock");
    const papers = window.CET4_TEXT_PAPERS || [];
    const curId = ui.mockPaperId || ui.paperId;
    const curTitle = ui.mockPaper.title;
    const done = mockPracticeSummary();
    const hasDone = done.l || done.r || done.w || done.t;
    const modeLabel = ui.mockKind === "random" ? "随机整卷" : ui.mockKind === "mix" ? "随机自由组卷" : ui.mockKind === "manual" ? "指定套卷" : "当前套卷";
    const sourceTags = ui.mockKind === "mix" && ui.mockSources ? `
      <div class="mock-source-tags">
        <span>写作 · ${esc(ui.mockSources.writing.title)}</span>
        <span>听力 · ${esc(ui.mockSources.listening.title)}</span>
        <span>阅读 · ${esc(ui.mockSources.reading.title)}</span>
        <span>翻译 · ${esc(ui.mockSources.translation.title)}</span>
      </div>` : "";
    return `
    <div class="exam-guide">
      <div class="card mock-source-card">
        <div class="row-between">
          <div><div class="eyebrow">试卷来源</div><h2 style="font-size:17px;margin:2px 0 0">选择试卷</h2></div>
          <span class="tiny muted">共 ${papers.length} 套</span>
        </div>
        <div class="mock-source-row">
          <button class="btn btn-sm ${ui.mockKind === "random" ? "btn-primary" : ""}" data-mock-pick="full">${icon("refresh")} 随机整卷</button>
          <button class="btn btn-sm ${ui.mockKind === "mix" ? "btn-primary" : ""}" data-mock-pick="mix">${icon("grid")} 随机自由组卷</button>
          <div class="paper-picker" data-paper-picker="mock">
            <button type="button" class="paper-picker-btn" data-paper-picker-toggle="mock" title="手动选择一套完整试卷">
              <span class="pp-kind">指定</span><span class="pp-title">${esc(curTitle)}</span><span class="pp-caret">▾</span>
            </button>
            <div class="paper-picker-menu">
              ${papers.map((p) => `<button type="button" class="paper-picker-opt ${ui.mockKind !== "mix" && curId === p.id ? "sel" : ""}" data-mock-paper-id="${p.id}">${esc(p.title)}</button>`).join("")}
            </div>
          </div>
        </div>
        <div class="mock-source-note"><span>${modeLabel}</span> · ${ui.mockKind ? "当前：" : ""}${esc(curTitle)}</div>
        ${sourceTags}
        <div class="mock-record ${hasDone ? "has" : ""}">${hasDone ? `已有作答：听力 ${done.l}/25 · 阅读 ${done.r}/30${done.w ? " · 写作已写" : ""}${done.t ? " · 翻译已写" : ""}` : "这套卷还没有作答记录"}</div>
      </div>
      <div class="card">
        <div class="eyebrow">全真模拟</div>
        <h2>${esc(ui.mockPaper.title)}</h2>
        <p>全真文本试卷 + 严格分段计时 + 答题卡。按写作、听力、阅读 + 翻译三个阶段进行，已结束的阶段会锁定；交卷前不显示答案。</p>
        ${ui.mockPaper.hasKey ? `<span class="tag green">${ui.mockPaper.partial ? "部分可自动批改" : "可自动批改"}</span>` : `<span class="tag purple">计时练习</span>`}
        <div class="exam-list">
          ${mockStages(M).map((s) => `<div class="it"><b>${s.zh}</b><span>${s.minutes} 分钟 · ${s.score} 分</span></div>`).join("")}
        </div>
        <div class="grid g2" style="margin:16px 0">
          <div class="pattern"><div class="en">总时长 125 分钟</div><div class="zh">写作 30 + 听力 25 + 阅读/翻译 70</div></div>
          <div class="pattern"><div class="en">${ui.mockPaper.hasKey ? (ui.mockPaper.partial ? "客观题部分自动批改（答案待补）" : "客观题自动批改") : "计时 + 答题卡"}</div><div class="zh">${ui.mockPaper.hasKey ? (ui.mockPaper.partial ? "已确认答案的题目自动批改；待核题目会标记，不计入错误" : "听力 1–25、阅读 26–55；写作/翻译交卷后给规则分和可选 AI 评分") : "按真实考试流程计时与作答"}</div></div>
        </div>
        <div class="mock-launch">
          <div class="mock-launch-info">
            <div class="mock-launch-kicker">准备开始</div>
            <div class="mock-launch-copy">开考后按写作 → 听力 → 阅读 + 翻译三个阶段计时，阅读和翻译共用 70 分钟；“提交当前阶段”只交当前阶段并进入下一阶段，答题卡底部的“结束整场”才会立即结束考试。</div>
          </div>
          <button class="btn btn-primary btn-lg mock-launch-btn" data-action="mock-start">${icon("play")} 开始模拟考试</button>
        </div>
        <div class="mock-launch-note">建议在安静环境一次做完；中途切到其他页面不会暂停计时。已做过的题目会自动带入答题卡，每个阶段提交后，可在顶部“已提交阶段得分”里查看已完成阶段的得分。</div>
      </div>
    </div>`;
  };

  function mockQuestionHTML(q, hideStem) {
    const user = ui.mock ? ui.mock.answers[q.n] : "";
    const opts = Object.keys(q.options).map((l) => `<button class="mp-opt ${user === l ? "sel" : ""}" data-mock-opt="${q.n}" data-l="${l}"><b>${l}</b> ${esc(q.options[l])}</button>`).join("");
    return `<div class="mp-q">
      <div class="mp-q-head">
        <b class="mp-n">${q.n}.</b>
        <span class="mp-stem ${hideStem ? "off" : ""}">${esc(q.stem)}</span>
        ${hideStem ? `<button class="mp-eye" data-mock-stem="${q.n}" title="显示题干">${icon("eye")}</button>` : ""}
      </div>
      <div class="mp-opts">${opts}</div>
    </div>`;
  }

  function mockReadingHTML() {
    const M = mockData();
    const banked = M.reading.types.find((t) => t.id === "banked");
    const matching = M.reading.types.find((t) => t.id === "matching");
    const p1 = M.reading.types.find((t) => t.id === "careful");
    const p2 = M.reading.types.find((t) => t.id === "careful2");
    const blanks = (p) => esc(p).replace(/__(\d+)__/g, (m, n) => `<b class="blank">${n}</b>`);
    const tab = ui.mockReadingTab || "banked";
    const tabs = `<div class="mp-tabs">${[
      ["banked", "选词填空"],
      ["matching", "长篇匹配"],
      ["careful", "仔细阅读一"],
      ["careful2", "仔细阅读二"]
    ].map(([id, label]) => `<button class="${tab === id ? "active" : ""}" data-mock-read-tab="${id}">${label}</button>`).join("")}</div>`;
    let body = "";
    if (tab === "banked") {
      body = `<h3 class="mp-section">Section A · 选词填空</h3>
        ${banked.passage.map((p) => `<p>${blanks(p)}</p>`).join("")}
        <div class="mp-bank">${banked.bank.map((b) => `<span><b>${b.l}</b> ${esc(b.w)}</span>`).join("")}</div>
        <div class="mp-note">在右侧答题卡 26–35 选择字母。</div>`;
    } else if (tab === "matching") {
      const letters = matching.letters && matching.letters.length ? matching.letters : matching.passage.map((p, i) => {
        const m = p.match(/^([A-P])\s*[\)）]/);
        return m ? m[1] : String.fromCharCode(65 + i);
      });
      body = `<h3 class="mp-section">Section B · 长篇匹配</h3>
        <h4 class="mp-sub">${esc(matching.passageTitle)}</h4>
        ${matching.passage.map((p) => {
          const m = p.match(/^([A-P])\s*[\)）]\s*([\s\S]*)$/);
          return m ? `<p><b class="para-label">${m[1]}</b>${esc(m[2])}</p>` : `<p>${esc(p)}</p>`;
        }).join("")}
        <div class="mp-statements">${matching.questions.map((q) => `<div class="mp-st"><b>${q.n}</b> ${esc(q.stem)}</div>`).join("")}</div>
        <div class="mp-note">在右侧答题卡 36–45 选择段落字母 ${letters[0]}–${letters[letters.length - 1]}。</div>`;
    } else if (tab === "careful") {
      body = `<h3 class="mp-section">Section C · Passage One</h3>
        ${p1.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
        ${p1.questions.map((q) => mockQuestionHTML(q, false)).join("")}`;
    } else {
      body = `<h3 class="mp-section">Section C · Passage Two</h3>
        ${p2.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
        ${p2.questions.map((q) => mockQuestionHTML(q, false)).join("")}`;
    }
    return `<div class="mp-head">Part III Reading Comprehension <span>40 minutes</span></div>${tabs}${body}`;
  }

  function mockPaperHTML() {
    const s = ui.mock.section;
    const M = mockData();
    if (ui.mock.stageIndex === 2) {
      const partTabs = `<div class="mock-part-tabs"><button class="${s === "reading" ? "active" : ""}" data-mock-part="reading">阅读 · 40 分钟</button><button class="${s === "translation" ? "active" : ""}" data-mock-part="translation">翻译 · 30 分钟</button></div>`;
      if (s === "translation") {
        return partTabs + `<div class="mp-head">Part IV Translation <span>30 minutes</span></div>
          <div class="mp-prompt zh">${esc(M.translation.promptZh)}</div>
          <div class="mp-note">在右侧答题卡翻译区作答，注意时态、单复数与冠词。</div>`;
      }
      return partTabs + mockReadingHTML();
    }
    if (s === "writing") {
      return `<div class="mp-head">Part I Writing <span>30 minutes</span></div>
        <div class="mp-prompt">${esc(M.writing.promptEn)}</div>
        <div class="mp-prompt zh">${esc(M.writing.promptZh)}</div>
        <div class="mp-note">在右侧答题卡写作区作答，120–180 词。</div>`;
    }
    if (s === "listening") {
      const audioBlock = !audioEnabled
        ? `<div class="mp-note">公开版仅提供文字题库与听力原文，不含原始听力音频；题干默认隐藏，点每题右上角眼睛显示。在右侧答题卡 1–25 作答。</div>`
        : `<div class="mp-audio">
          <audio id="mockAudio" preload="auto" src="${resolveAudio(M.meta.audio)}" hidden></audio>
          <div class="mp-audio-row">
            <button class="btn btn-primary btn-sm" data-mock-audio-play>${icon("volume")} 播放听力</button>
            <div class="mp-progress"><input id="mockAudioSeek" type="range" min="0" max="100" step="0.1" value="0" aria-label="听力进度"><span id="mockAudioTime">0:00 / --:--</span></div>
          </div>
          <div class="mp-rates">${[0.75, 1, 1.25, 1.5, 2].map((r) => `<button data-mock-rate="${r}" class="${(ui.mock.rate || 1) === r ? "active" : ""}">${r}×</button>`).join("")}</div>
        </div>
        <div class="mp-note">听力音频播放一次，支持倍速和拖动进度；题干默认隐藏，点每题右上角眼睛显示。在右侧答题卡 1–25 作答。</div>`;
      return `<div class="mp-head">Part II Listening Comprehension <span>25 minutes</span></div>${audioBlock}${M.listening.sections.map((sec) => `<h3 class="mp-section">${esc(sec.title)}</h3>${sec.questions.map((q) => mockQuestionHTML(q, true)).join("")}`).join("")}`;
    }
    return mockReadingHTML();
  }

  function bindMockAudio() {
    const a = $("#mockAudio");
    if (!a) return;
    const seek = $("#mockAudioSeek");
    const time = $("#mockAudioTime");
    a.playbackRate = Number(ui.mock && ui.mock.rate) || 1;
    const sync = () => {
      const duration = Number.isFinite(a.duration) ? a.duration : 0;
      const current = Number.isFinite(a.currentTime) ? a.currentTime : 0;
      if (seek) seek.value = duration ? String((current / duration) * 100) : "0";
      if (time) time.textContent = `${fmt(current)} / ${duration ? fmt(duration) : "--:--"}`;
    };
    ["loadedmetadata", "timeupdate", "ended", "play", "pause"].forEach((evt) => a.addEventListener(evt, sync));
    if (seek) seek.addEventListener("input", () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        a.currentTime = (Number(seek.value) / 100) * a.duration;
        sync();
      }
    });
    $$(".mp-rates button").forEach((b) => b.classList.toggle("active", Number(b.dataset.mockRate) === a.playbackRate));
    sync();
  }

  function mockSeed() {
    const t = mockTargetIds();
    const lstate = stateForPaper(t.listening);
    const rstate = stateForPaper(t.reading);
    const answers = {};
    const lAnswers = (lstate.listening || {}).answers || {};
    const lPaper = (lstate.paper || {});
    for (let n = 1; n <= 25; n++) {
      let v = lAnswers[n];
      if (!v) {
        const key = n <= 7 ? "l-A" : n <= 15 ? "l-B" : "l-C";
        v = ((lPaper[key] || {}).answers || {})[n];
      }
      if (v) answers[n] = v;
    }
    const banked = ((rstate.paper || {})["r-banked"] || {}).answers || {};
    const matching = ((rstate.paper || {})["r-matching"] || {}).answers || {};
    const careful = (rstate.reading || {}).answers || {};
    for (let n = 26; n <= 35; n++) if (banked[n]) answers[n] = banked[n];
    for (let n = 36; n <= 45; n++) if (matching[n]) answers[n] = matching[n];
    for (let n = 46; n <= 55; n++) if (careful[n]) answers[n] = careful[n];
    return {
      answers,
      writing: ((stateForPaper(t.writing).writing || {}).draft || ""),
      translation: ((stateForPaper(t.translation).translation || {}).draft || "")
    };
  }

  function mockStageScore(index) {
    if (!ui.mock) return null;
    const stage = mockStages()[index];
    if (!stage) return null;
    const m = ui.mock;
    const M = mockData();
    if (stage.id === "writing") {
      const words = countWords(m.writing);
      const rule = analyzeWriting(m.writing);
      const est = Math.round((rule.total / 15) * 106.5 * 10) / 10;
      return { id: stage.id, zh: "写作", detail: `${words} 词 · 规则估分 ${rule.total}/15（约 ${est}/106.5）`, score: est, estimated: true };
    }
    const keyInfo = paperKeyInfo(M);
    if (stage.id === "listening") {
      if (!ui.mockPaper.hasKey || !keyInfo.lAvail) return { id: stage.id, zh: "听力", detail: keyInfo.lAvail ? "答案尚未确认，暂不可评分" : "答案待核对，暂不可评分", score: null };
      const keys = keyInfo.lk || [];
      const ok = keys.reduce((n, k, i) => n + (k && m.answers[i + 1] === k ? 1 : 0), 0);
      const score = Math.round((248.5 * ok / keyInfo.lAvail) * 10) / 10;
      return { id: stage.id, zh: "听力", detail: `${ok}/${keyInfo.lAvail} 已核题正确 · 约 ${score.toFixed(1)} 分${keyInfo.lAvail < 25 ? `；${25 - keyInfo.lAvail} 题答案待核` : ""}`, score, partial: keyInfo.lAvail < 25 };
    }
    const readingWords = countWords(m.translation);
    if (!ui.mockPaper.hasKey || !keyInfo.rAvail) return { id: stage.id, zh: "阅读 + 翻译", detail: `阅读答案尚未确认；翻译 ${readingWords} 词`, score: null };
    const keys = keyInfo.rk || [];
    const ok = keys.reduce((n, k, i) => n + (k && m.answers[26 + i] === k ? 1 : 0), 0);
    const score = Math.round((248.5 * ok / keyInfo.rAvail) * 10) / 10;
    return { id: stage.id, zh: "阅读 + 翻译", detail: `阅读 ${ok}/${keyInfo.rAvail} 已核题 · 约 ${score.toFixed(1)} 分${keyInfo.rAvail < 30 ? `（${30 - keyInfo.rAvail} 题答案待核）` : ""}；翻译 ${readingWords} 词`, score, partial: keyInfo.rAvail < 30 };
  }

  function updateMockScoreButton() {
    const btn = $("[data-mock-score-view]");
    if (!btn) return;
    btn.style.display = (ui.mock && ui.mock.scores && ui.mock.scores.length) ? "inline-flex" : "none";
  }

  function captureMockStageScore(index) {
    if (!ui.mock) return;
    const item = mockStageScore(index);
    if (!item) return;
    if (!ui.mock.scores) ui.mock.scores = [];
    if (!ui.mock.scores.some((x) => x.id === item.id)) ui.mock.scores.push(item);
    updateMockScoreButton();
  }

  function showMockScores() {
    if (!ui.mock) return;
    const body = $("#mockPeekBody");
    const box = $("#mockPeekBox");
    if (!body || !box) return;
    const scores = ui.mock.scores || [];
    if (!scores.length) { toast("还没有已交卷的部分"); return; }
    const hasWriting = scores.some((x) => x.id === "writing");
    const aiWriting = hasWriting && ui.mock ? `<div class="mpk-ai-block"><div class="mpk-ai-title">写作 · AI 接手评分<span>可选</span></div>${aiScorePanelHTML("writing", ui.mock.writing, { key: "mock-stage-writing" })}</div>` : "";
    body.innerHTML = `<div class="mpk-kicker">已提交阶段</div>
      <div class="mpk-list">${scores.map((x) => `<div class="mpk-row"><div><b>${esc(x.zh)}</b><span>${esc(x.detail)}</span></div>${x.score != null ? `<strong>${x.score}<small>${x.estimated ? "参考分" : "分"}</small></strong>` : ""}</div>`).join("")}</div>
      ${aiWriting}
      <div class="mpk-note">各阶段交卷后的分数单独保留；最终成绩在整场考试结束后统一结算。AI 分只用于当前复盘。</div>`;
    box.classList.add("show");
  }

  function startMockClock() {
    if (!ui.mock || ui.mock.paused) return;
    clearInterval(ui.mock.id);
    ui.mock.id = setInterval(() => {
      if (!ui.mock || ui.mock.paused) return;
      ui.mock.left--;
      ui.mock.totalLeft--;
      const el = $("#mockTimer");
      if (el) {
        el.textContent = fmt(ui.mock.left);
        el.classList.toggle("warn", ui.mock.left <= 300);
      }
      const total = $("#mockTotal");
      if (total) total.textContent = `总 ${fmt(ui.mock.totalLeft)}`;
      if (ui.mock.left <= 0) goMockStage(ui.mock.stageIndex + 1, true);
    }, 1000);
  }

  const PAUSE_BAR_KEY = "cet4master.pauseBarPos";

  function placePauseBar(left, top) {
    const bar = $("#mockResumeBar");
    if (!bar) return;
    const w = bar.offsetWidth || 260;
    const h = bar.offsetHeight || 44;
    const x = Math.max(8, Math.min(window.innerWidth - w - 8, Number(left) || 8));
    const y = Math.max(8, Math.min(window.innerHeight - h - 8, Number(top) || 74));
    bar.style.left = `${x}px`;
    bar.style.top = `${y}px`;
    bar.style.bottom = "auto";
    bar.style.transform = "none";
  }

  function positionPauseBar() {
    const bar = $("#mockResumeBar");
    if (!bar || !bar.classList.contains("show")) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(PAUSE_BAR_KEY) || "null"); } catch (e2) {}
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
      placePauseBar(saved.left, saved.top);
    } else {
      placePauseBar((window.innerWidth - bar.offsetWidth) / 2, 74);
    }
  }

  function showPauseBar() {
    const bar = $("#mockResumeBar");
    if (!bar) return;
    bar.classList.add("show");
    requestAnimationFrame(positionPauseBar);
  }

  function initPauseBarDrag() {
    const bar = $("#mockResumeBar");
    if (!bar) return;
    let drag = null;
    bar.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = bar.getBoundingClientRect();
      drag = { x: e.clientX - r.left, y: e.clientY - r.top };
      bar.classList.add("dragging");
      bar.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    bar.addEventListener("pointermove", (e) => {
      if (!drag) return;
      placePauseBar(e.clientX - drag.x, e.clientY - drag.y);
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      bar.classList.remove("dragging");
      try { localStorage.setItem(PAUSE_BAR_KEY, JSON.stringify({ left: parseFloat(bar.style.left), top: parseFloat(bar.style.top) })); } catch (e3) {}
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    window.addEventListener("resize", positionPauseBar);
  }

  function setMockPaused(paused) {
    if (!ui.mock) return;
    const next = !!paused;
    if (ui.mock.paused === next) return;
    ui.mock.paused = next;
    const a = $("#mockAudio");
    const shell = $("#examShell");
    const bar = $("#mockResumeBar");
    const overlay = $("#mockPauseOverlay");
    if (next) {
      clearInterval(ui.mock.id);
      ui.mock.id = null;
      ui.mock.audioWasPlaying = !!(a && !a.paused && !a.ended);
      if (a) a.pause();
      toggleFontPop(false);
      $("#mockPeekBox")?.classList.remove("show");
      closeMockLetterPicker();
      if (shell) shell.style.display = "flex";
      document.body.style.overflow = "hidden";
      if (overlay) overlay.classList.add("show");
      if (bar) bar.classList.remove("show");
    } else {
      if (a && ui.mock.audioWasPlaying && !a.ended) a.play().catch(() => {});
      ui.mock.audioWasPlaying = false;
      if (overlay) overlay.classList.remove("show");
      if (shell) shell.style.display = "flex";
      document.body.style.overflow = "hidden";
      if (bar) bar.classList.remove("show");
      startMockClock();
    }
    const btn = $("[data-mock-pause]");
    if (btn) {
      btn.innerHTML = next ? `${icon("play")} 继续` : `${icon("pause")} 暂停`;
      btn.title = next ? "继续考试" : "暂停考试";
    }
  }

  function leavePausedMock() {
    if (!ui.mock || !ui.mock.paused) return;
    const shell = $("#examShell");
    const overlay = $("#mockPauseOverlay");
    if (overlay) overlay.classList.remove("show");
    if (shell) shell.style.display = "none";
    document.body.style.overflow = "";
    ui.view = "mock";
    render();
    window.scrollTo(0, 0);
    showPauseBar();
  }

  function startMock() {
    if (ui.mock) return;
    if (!ui.mockData) {
      ui.mockData = D;
      ui.mockPaperId = ui.paperId;
      ui.mockKind = "manual";
      ui.mockSources = null;
      ui.mockPinned = false;
      syncMockMeta();
    }
    const M = mockData();
    const seed = ui.mockNoSeed ? { answers: {}, writing: "", translation: "" } : mockSeed();
    ui.mockNoSeed = false;
    ui.mockPage = 2;
    ui.mockReadingTab = "banked";
    const firstMinutes = M.mock.sections[0].minutes;
    ui.mock = {
      left: firstMinutes * 60,
      totalLeft: M.mock.sections.reduce((n, x) => n + x.minutes, 0) * 60,
      section: M.mock.sections[0].id,
      stageIndex: 0,
      stage: "writing",
      answers: seed.answers,
      marked: {},
      writing: seed.writing,
      translation: seed.translation,
      id: null,
      started: Date.now(),
      paused: false,
      audioWasPlaying: false,
      rate: 1,
      scores: [],
      sheetCard: "1"
    };
    document.body.style.overflow = "hidden";
    const shell = document.createElement("div");
    shell.className = "exam-shell";
    shell.id = "examShell";
    shell.innerHTML = `
      <div class="exam-head">
        <div class="brand-mark" style="width:34px;height:34px;border-radius:10px;font-size:12px">C4</div>
        <div>
          <div class="exam-timer" id="mockTimer">${fmt(ui.mock.left)}</div>
          <div class="tiny muted" style="text-align:center"><span id="mockStage">当前：${mockStages(M)[0].zh}</span> · <span id="mockTotal">总 ${fmt(ui.mock.totalLeft)}</span></div>
        </div>
        <div class="exam-tabs" id="mockTabs">
          ${mockStages(M).map((s, i) => `<button data-mock-nav="${s.id}" class="${ui.mock.stageIndex === i ? "active" : ""}" ${i !== 0 ? "disabled" : ""}>${s.zh}</button>`).join("")}
        </div>
        <div style="margin-left:auto;display:flex;gap:8px;align-items:center">
          <span class="tiny muted" id="mockProgress">0 已答</span>
          <button class="btn btn-sm" data-mock-score-view style="display:none" title="查看已提交阶段的得分">${icon("target")} 已提交阶段得分</button>
          <button class="btn btn-sm" data-mock-pause title="暂停考试">${icon("pause")} 暂停</button>
          <button class="btn btn-sm" data-mock-toggle-sheet title="打开或关闭答题卡">答题卡</button>
          <button class="btn btn-sm" data-mock-exit>退出</button>
          <button class="btn btn-sm btn-primary header-global" data-mock-submit title="提交全卷并结束考试">提交全卷</button>
        </div>
      </div>
      <div class="exam-body">
        <div class="exam-paper" id="examPaperPane">
          <div class="exam-text-paper" id="examTextPaper">${mockPaperHTML()}</div>
        </div>
        <aside class="exam-sheet" id="examSheet">
          <div class="exam-sheet-head"><b style="font-size:12px">答题卡</b><span class="tiny muted" id="mockAnswered">0 / 55</span></div>
          <div class="exam-sheet-body" id="examSheetBody"></div>
          <div class="sheet-legend"><span><i style="background:rgba(135,86,232,.5)"></i>已答</span><span><i style="background:rgba(255,255,255,.08)"></i>未答</span><span><i style="box-shadow:inset 0 0 0 1px #ffc46b"></i>标记</span></div>
          <div class="exam-foot"><button class="btn btn-sm" data-font-open title="调整正文字号">Aa</button><button class="btn btn-sm btn-ghost footer-global" data-mock-submit title="结束整场模拟考试">结束整场</button><button class="btn btn-primary" style="flex:1" data-mock-section-submit title="提交当前阶段">提交当前阶段</button></div>
        </aside>
      </div>
      <div class="mock-peek-box" id="mockPeekBox">
        <button class="mpk-close" data-mock-peek-close title="关闭">×</button>
        <div id="mockPeekBody"></div>
      </div>
      <div class="mock-pause-overlay" id="mockPauseOverlay">
        <button class="mock-pause-back" data-mock-pause-leave>${icon("back")} 返回网站</button>
        <div class="mock-pause-card">
          <div class="eyebrow">考试暂停</div>
          <h2>考试已暂停</h2>
          <p>计时和听力音频都已暂停。点击“继续考试”接着作答，也可以点左上角“返回网站”先去处理其他事情，暂停状态会一直保留。</p>
          <button class="btn btn-primary btn-lg" data-mock-resume>${icon("play")} 继续考试</button>
        </div>
      </div>
`;
    document.body.appendChild(shell);
    renderSheet();
    updateMockSubmitLabels();
    updateMockScoreButton();
    startMockClock();
  }

  function mockMatchingLetters() {
    const type = mockData().reading.types.find((t) => t.id === "matching");
    if (type && type.letters && type.letters.length) return type.letters;
    return "ABCDEFGHIJKLMNO".split("");
  }

  function mockLetterOptions(n) {
    return n >= 26 && n <= 35 ? "ABCDEFGHIJKLMNO".split("") : mockMatchingLetters();
  }

  function closeMockLetterPicker() {
    $("#mockLetterPop")?.remove();
  }

  function openMockLetterPicker(n, btn) {
    if (!ui.mock || Number(ui.mock.stageIndex) !== 2) return;
    closeMockLetterPicker();
    const letters = mockLetterOptions(Number(n));
    const current = ui.mock.answers[n] || "";
    const pop = document.createElement("div");
    pop.id = "mockLetterPop";
    pop.className = "mock-letter-pop";
    pop.innerHTML = `<div class="mock-letter-head">第 ${n} 题 · 选择字母</div><div class="mock-letter-grid">${letters.map((l) => `<button type="button" data-mock-letter-value="${l}" data-n="${n}" class="${current === l ? "sel" : ""}">${l}</button>`).join("")}</div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    const width = Math.min(280, Math.max(190, window.innerWidth - 16));
    pop.style.width = `${width}px`;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left));
    let top = r.bottom + 6;
    if (top + pop.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - pop.offsetHeight - 6);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function renderSheet() {
    const body = $("#examSheetBody");
    if (!body || !ui.mock) return;
    const letters = ["A", "B", "C", "D"];
    const stage = Number(ui.mock.stageIndex) || 0;
    const card = ui.mock.sheetCard || (stage === 2 ? "2" : "1");
    const canWrite = stage === 0;
    const canListen = stage === 1;
    const canRead = stage === 2;
    const flag = (n, on) => `<button data-mock-flag="${n}" ${on ? "" : "disabled"} title="标记本题，稍后回看" aria-label="标记第 ${n} 题" style="width:16px;color:${ui.mock.marked[n] ? "#ffc46b" : "var(--muted-2)"}">⚑</button>`;
    const row = (n, ls, on) => `<div class="sheet-row"><span class="n">${n}</span>${ls.map((l) => `<button data-mock-q="${n}" data-l="${l}" ${on ? "" : "disabled"} class="${ui.mock.answers[n] === l ? "sel" : ""} ${ui.mock.marked[n] ? "mark" : ""}">${l}</button>`).join("")}${flag(n, on)}</div>`;
    const letterRow = (n, on) => {
      const value = ui.mock.answers[n] || "";
      return `<div class="sheet-row"><span class="n">${n}</span><button type="button" class="mock-letter-btn ${value ? "has" : ""}" data-mock-letter-open="${n}" ${on ? "" : "disabled"}><span>${value || "选择"}</span><i>▾</i></button>${flag(n, on)}</div>`;
    };
    const cardTabs = `<div class="sheet-card-tabs">
      <button type="button" class="sheet-card-tab ${card === "1" ? "active" : ""}" data-mock-sheet-card="1"><b>答题卡 1</b><span>写作 · 听力</span></button>
      <button type="button" class="sheet-card-tab ${card === "2" ? "active" : ""}" data-mock-sheet-card="2"><b>答题卡 2</b><span>阅读 · 翻译</span></button>
    </div>`;
    const writing = `<div class="sheet-group ${canWrite ? "" : "locked"}"><h4><span>写作</span><em>${canWrite ? "当前" : "已锁定"}</em></h4><textarea class="exam-textarea" id="mockWriting" ${canWrite ? "" : "readonly"} placeholder="在这里写作文（120–180 词）">${esc(ui.mock.writing)}</textarea></div>`;
    const listening = `<div class="sheet-group ${canListen ? "" : "locked"}"><h4><span>听力 · 1–25</span><em>${canListen ? "当前" : "已锁定"}</em></h4>${Array.from({ length: 25 }, (_, i) => row(i + 1, letters, canListen)).join("")}</div>`;
    const reading = `<div class="sheet-group ${canRead ? "" : "locked"}"><h4><span>阅读 · 26–35 选词</span><em>${canRead ? "当前" : "已锁定"}</em></h4>${Array.from({ length: 10 }, (_, i) => letterRow(26 + i, canRead)).join("")}</div>
      <div class="sheet-group ${canRead ? "" : "locked"}"><h4><span>阅读 · 36–45 匹配</span></h4>${Array.from({ length: 10 }, (_, i) => letterRow(36 + i, canRead)).join("")}</div>
      <div class="sheet-group ${canRead ? "" : "locked"}"><h4><span>阅读 · 46–55 仔细阅读</span></h4>${Array.from({ length: 10 }, (_, i) => row(46 + i, letters, canRead)).join("")}</div>`;
    const translation = `<div class="sheet-group ${canRead ? "" : "locked"}"><h4><span>翻译</span><em>${canRead ? "当前" : "已锁定"}</em></h4><textarea class="exam-textarea" id="mockTranslation" ${canRead ? "" : "readonly"} placeholder="在这里写英文译文">${esc(ui.mock.translation)}</textarea></div>`;
    body.innerHTML = cardTabs + (card === "1" ? writing + listening : reading + translation);
    body.scrollTop = 0;
    updateMockProgress();
  }

  function updateMockProgress() {
    if (!ui.mock) return;
    const obj = Object.keys(ui.mock.answers).length;
    const a = $("#mockAnswered"), b = $("#mockProgress");
    if (a) a.textContent = `${obj} / 55`;
    if (b) b.textContent = `${obj} 已答`;
  }
  function syncMockAnswer(n, l) {
    if (!ui.mock) return;
    const need = n <= 25 ? 1 : n <= 55 ? 2 : -1;
    if (need !== Number(ui.mock.stageIndex)) return;
    if (l) ui.mock.answers[n] = l; else delete ui.mock.answers[n];
    $$(`[data-mock-opt="${n}"]`).forEach((b) => b.classList.toggle("sel", b.dataset.l === l));
    const first = document.querySelector(`.sheet-row [data-mock-q="${n}"]`);
    const row = first ? first.closest(".sheet-row") : null;
    if (row) row.querySelectorAll("[data-mock-q]").forEach((b) => b.classList.toggle("sel", b.dataset.l === l));
    updateMockProgress();
  }

  function switchMockSection(id) {
    if (!ui.mock) return;
  }

  function goMockStage(index, auto) {
    if (!ui.mock) return;
    const stages = mockStages();
    if (index >= stages.length) { finishMock(true); return; }
    if (index < ui.mock.stageIndex) return;
    const stage = stages[index];
    if (index > ui.mock.stageIndex) captureMockStageScore(ui.mock.stageIndex);
    const oldAudio = $("#mockAudio");
    if (oldAudio) oldAudio.pause();
    ui.mock.audioWasPlaying = false;
    ui.mock.stageIndex = index;
    ui.mock.stage = stage.id;
    ui.mock.sheetCard = index === 2 ? "2" : "1";
    ui.mock.section = stage.id === "reading-translation" ? "reading" : stage.id;
    ui.mock.left = stage.minutes * 60;

    $$("#mockTabs button").forEach((b) => {
      const i = stages.findIndex((x) => x.id === b.dataset.mockNav);
      b.classList.toggle("active", i === index);
      b.disabled = i !== index;
    });
    const peek = $("#mockPeekBox");
    if (peek) peek.classList.remove("show");
    const timer = $("#mockTimer");
    if (timer) { timer.textContent = fmt(ui.mock.left); timer.classList.remove("warn"); }
    const total = $("#mockTotal");
    if (total) total.textContent = `总 ${fmt(ui.mock.totalLeft)}`;
    const stageEl = $("#mockStage");
    if (stageEl) stageEl.textContent = `当前：${stage.zh}`;

    const p = $("#examTextPaper");
    if (p) { p.innerHTML = mockPaperHTML(); p.scrollTop = 0; }
    bindMockAudio();
    renderSheet();
    updateMockSubmitLabels();
    updateMockScoreButton();
    if (auto) toast(`${stage.zh}时间结束，已自动进入下一部分`);
  }

  function switchMockPart(part) {
    if (!ui.mock || ui.mock.stageIndex !== 2) return;
    if (part !== "reading" && part !== "translation") return;
    ui.mock.section = part;
    const p = $("#examTextPaper");
    if (p) { p.innerHTML = mockPaperHTML(); p.scrollTop = 0; }
    $("#mockPeekBox")?.classList.remove("show");
  }

  function setExamPage(n) {
    if (!ui.mockPaper.pages) return;
    const total = ui.mockPaper.pages;
    ui.mockPage = Math.max(1, Math.min(total, n));
    const img = $("#examPageImg");
    if (img) {
      img.src = `${ui.mockPaper.imgDir}page-${String(ui.mockPage).padStart(2, "0")}.webp`;
      img.alt = `试卷第 ${ui.mockPage} 页`;
    }
    const lbl = $("#mockPageLabel");
    if (lbl) lbl.textContent = `${ui.mockPage} / ${total}`;
    const sc = $(".paper-scroll");
    if (sc) sc.scrollTop = 0;
  }

  function updateMockSubmitLabels() {
    if (!ui.mock) return;
    const stages = mockStages();
    const idx = ui.mock.stageIndex;
    const cur = stages[idx];
    const next = stages[idx + 1];
    $$("[data-mock-section-submit]").forEach((b) => {
      b.textContent = next ? `完成${cur.zh} · 进入${next.zh}` : "提交当前阶段 · 交卷";
      b.title = next ? `提交${cur.zh}并进入${next.zh}` : "提交阅读 + 翻译并交卷";
    });
  }

  function submitMockSection() {
    if (!ui.mock) return;
    const stages = mockStages();
    const idx = ui.mock.stageIndex;
    const cur = stages[idx];
    const next = stages[idx + 1];
    if (!next) { finishMock(false); return; }
    confirmBox(`提前完成${cur.zh}？`, `本阶段提交后会锁定并进入${next.zh}，本阶段剩余时间不保留。`, () => {
      goMockStage(idx + 1, false);
      toast(`${cur.zh}已提交，可在“已提交阶段得分”查看`);
    }, `进入${next.zh}`);
  }

  function finishMock(auto) {
    if (!ui.mock) return;
    if (!auto) {
      const answered = Object.keys(ui.mock.answers).length;
      const early = ui.mock.stageIndex < 2;
      confirmBox("确认交卷？", `已答 ${answered}/55 道客观题。${early ? "现在交卷会结束整场考试，未进行到的板块不计分。" : "交卷后不能修改答案。"}`, () => doFinishMock(false), "交卷");
    } else {
      doFinishMock(true);
    }
  }

  function syncMockToPractice(m) {
    const t = mockTargetIds();
    const reached = Number(m.stageIndex) || 0;
    const touched = new Set();
    const touchedModules = new Set();
    snapshotCurrentPaper();
    const ensure = (id) => {
      if (!S.papers[id]) S.papers[id] = defaultPaperState();
      touched.add(id);
      return S.papers[id];
    };
    const listeningAnswers = {};
    for (let n = 1; n <= 25; n++) if (m.answers[n]) listeningAnswers[n] = m.answers[n];
    if (t.listening && reached >= 1) {
      touchedModules.add("listening");
      const st = ensure(t.listening);
      st.listening = st.listening || { answers: {}, submitted: false, submittedSec: {}, marked: {} };
      st.listening.answers = { ...(st.listening.answers || {}), ...listeningAnswers };
      st.listening.submitted = true;
      st.listening.submittedSec = { ...(st.listening.submittedSec || {}), A: true, B: true, C: true };
    }
    if (t.reading && reached >= 2) {
      touchedModules.add("reading");
      const st = ensure(t.reading);
      st.paper = st.paper || {};
      st.reading = st.reading || { answers: {}, submitted: false, submittedTypes: {}, marked: {} };
      const banked = {};
      const matching = {};
      const careful = {};
      for (let n = 26; n <= 35; n++) if (m.answers[n]) banked[n] = m.answers[n];
      for (let n = 36; n <= 45; n++) if (m.answers[n]) matching[n] = m.answers[n];
      for (let n = 46; n <= 55; n++) if (m.answers[n]) careful[n] = m.answers[n];
      st.paper["r-banked"] = { ...(st.paper["r-banked"] || {}), answers: { ...((st.paper["r-banked"] || {}).answers || {}), ...banked }, submitted: true };
      st.paper["r-matching"] = { ...(st.paper["r-matching"] || {}), answers: { ...((st.paper["r-matching"] || {}).answers || {}), ...matching }, submitted: true };
      st.reading.answers = { ...(st.reading.answers || {}), ...careful };
      st.reading.submitted = true;
      st.reading.submittedTypes = { ...(st.reading.submittedTypes || {}), banked: true, matching: true, careful: true, careful2: true };
    }
    if (t.writing && m.writing.trim()) {
      touchedModules.add("writing");
      const st = ensure(t.writing);
      st.writing = { ...(st.writing || {}), draft: m.writing };
    }
    if (t.translation && reached >= 2 && m.translation.trim()) {
      touchedModules.add("translation");
      const st = ensure(t.translation);
      st.translation = { ...(st.translation || {}), draft: m.translation };
    }
    if (touched.has(ui.paperId)) applyPaperState(ui.paperId);
    Object.keys(t).forEach((m) => {
      if (!t[m] || !touchedModules.has(m)) return;
      ui.modulePaper[m] = t[m];
      S.settings.modulePaper = { ...(S.settings.modulePaper || {}), [m]: t[m] };
    });
    save();
  }

  function doFinishMock(auto) {
    const m = ui.mock;
    if (!m) return;
    captureMockStageScore(m.stageIndex);
    closeMockLetterPicker();
    clearInterval(m.id);
    const audio = $("#mockAudio");
    if (audio) audio.pause();
    const M = mockData();
    const reached = Number(m.stageIndex) || 0;
    const hasKey = !!ui.mockPaper.hasKey;
    const writingAnalysis = analyzeWriting(m.writing);
    const translationAnalysis = analyzeTranslation(m.translation);
    let lc = null, rc = null, ls = null, rs = null, estimated = null;
    const keyInfo = paperKeyInfo(M);
    const lAvail = reached >= 1 ? keyInfo.lAvail : 0;
    const rAvail = reached >= 2 ? keyInfo.rAvail : 0;
    if (hasKey) {
      const keys = M.mock.keys;
      lc = reached >= 1 ? keys.listening.filter((k, i) => k && m.answers[i + 1] === k).length : 0;
      rc = reached >= 2 ? keys.reading.filter((k, i) => k && m.answers[26 + i] === k).length : 0;
      ls = lAvail ? Math.round((248.5 * lc) / lAvail) : 0;
      rs = rAvail ? Math.round((248.5 * rc) / rAvail) : 0;
      const subjective = (writingAnalysis.total / 15) * 106.5 + (translationAnalysis.total / 15) * 106.5;
      estimated = Math.round(ls + rs + subjective);
      const allListen = M.listening.sections.reduce((a, sec) => a.concat(sec.questions || []), []);
      const allRead = M.reading.types.reduce((a, type) => a.concat(type.questions || []), []);
      if (reached >= 1) keys.listening.forEach((k, i) => {
        const n = i + 1;
        if (k && m.answers[n] && m.answers[n] !== k) {
          const q = allListen.find((x) => x.n === n);
          addMistake({ module: "listening", n, stem: q ? q.stem : `听力第 ${n} 题`, your: m.answers[n], correct: k, explain: q ? q.explain : "", source: `${M.mock.title} · 模考` });
        }
      });
      if (reached >= 2) keys.reading.forEach((k, i) => {
        const n = 26 + i;
        if (k && m.answers[n] && m.answers[n] !== k) {
          const q = allRead.find((x) => x.n === n);
          addMistake({ module: "reading", n, stem: q ? q.stem : `阅读第 ${n} 题`, your: m.answers[n], correct: k, explain: q ? q.explain : "", source: `${M.mock.title} · 模考` });
        }
      });
      if (reached >= 1 && lAvail) recordResult("listening", lc, lAvail);
      if (reached >= 2 && rAvail) recordResult("reading", rc, rAvail);
    }
    const listenReview = M.listening.sections.reduce((a, sec) => a.concat((sec.questions || []).map((q) => ({ n: q.n, stem: q.stem || "", user: m.answers[q.n] || "", answer: q.answer, explain: q.explain || "" }))), []);
    const readReview = M.reading.types.reduce((a, type) => a.concat((type.questions || []).map((q) => ({ n: q.n, stem: q.stem || "", user: m.answers[q.n] || "", answer: q.answer, explain: q.explain || "" }))), []);
    syncMockToPractice(m);
    S.stats.mocks.unshift({ date: todayKey(), title: ui.mockPaper.title, score: estimated, lc: lc || 0, rc: rc || 0 });
    S.stats.mocks = S.stats.mocks.slice(0, 12);
    save();
    ui.mock = null;
    document.body.style.overflow = "";
    const shell = $("#examShell");
    if (shell) shell.remove();
    const writingContext = { promptEn: M.writing.promptEn, promptZh: M.writing.promptZh, keyPoints: M.writing.keyPoints || [], reference: (M.writing.model || []).join(" ") };
    const translationContext = { promptZh: M.translation.promptZh, reference: M.translation.reference || "" };
    ui.mockResult = { hasKey, lc, rc, ls, rs, lAvail, rAvail, estimated, auto, early: !auto && reached < 2, answered: Object.keys(m.answers).length, writingWords: countWords(m.writing), transWords: countWords(m.translation), scores: (m.scores || []).slice(), listenReview, readReview, writingAnalysis, translationAnalysis, writingText: m.writing, translationText: m.translation, writingContext, translationContext };
    ui.view = "mock";
    setNav("mock");
    render();
    window.scrollTo(0, 0);
    toast(auto ? "时间到，已自动交卷；作答已同步到专题训练" : "已交卷，作答已同步到专题训练");
  }

  function mockTextReviewHTML(r) {
    const issues = (analysis) => (analysis && analysis.issues ? analysis.issues.slice(0, 7) : []).map(([level, text]) => `<div class="review-issue ${level}">${esc(text)}</div>`).join("");
    if (!r.hasKey) {
      return `<details class="card card-pad result-review">
        <summary>文本复盘与规则估分<span>答案待确认的题目不做对错判断</span></summary>
        ${scoreDuoHTML("writing", r.writingText || "", { analysis: r.writingAnalysis, key: "mock-writing" })}
        ${scoreDuoHTML("translation", r.translationText || "", { analysis: r.translationAnalysis, key: "mock-translation" })}
        <div class="review-note">答案待确认的题目不做对错判断；写作和翻译可同时查看本地规则分与可选的 AI 评分。</div>
      </details>`;
    }
    const wrongRows = (list, label) => {
      const rows = list.filter((x) => x.answer != null && x.answer !== "" && x.user !== x.answer);
      if (!rows.length) return `<div class="review-part"><h4>${label}</h4><div class="review-issue ok">没有错题。</div></div>`;
      return `<div class="review-part"><h4>${label} · ${rows.length} 道需要复盘</h4>${rows.map((x) => `<div class="review-q"><b>${x.n}</b><div><div class="review-stem">${esc(x.stem || `第 ${x.n} 题`)}</div><div class="review-ans">你的 <em>${esc(x.user || "—")}</em> · 正确 <strong>${esc(x.answer)}</strong></div>${x.explain ? `<div class="review-exp">${esc(x.explain)}</div>` : ""}</div></div>`).join("")}</div>`;
    };
    return `<details class="card card-pad result-review">
      <summary>文本解析与估分<span>听力 / 阅读错题 + 写作 / 翻译本地与 AI 评分</span></summary>
      <div class="review-columns">
        ${wrongRows(r.listenReview || [], "听力错题")}
        ${wrongRows(r.readReview || [], "阅读错题")}
      </div>
      ${scoreDuoHTML("writing", r.writingText || "", { analysis: r.writingAnalysis, key: "mock-writing" })}
      ${scoreDuoHTML("translation", r.translationText || "", { analysis: r.translationAnalysis, key: "mock-translation" })}
      <div class="review-note">文本估分基于字数、结构、关键词、语法和拼写规则，不是官方阅卷分数。AI 评分使用你在设置中配置的接口，结果仅供参考。</div>
    </details>`;
  }

  function mockResultView() {
    const r = ui.mockResult;
    if (!r.hasKey) {
      return `<div class="exam-guide"><div class="card">
        <div class="result-hero">
          <div class="lbl">考试完成</div>
          <div class="big" style="font-size:38px">已完成</div>
          <div class="muted small">客观题已答 ${r.answered}/55 · 写作 ${r.writingWords} 词 · 翻译 ${r.transWords} 词</div>
        </div>
        <div class="pattern" style="margin-top:12px"><div class="en">练习完成</div><div class="zh">本次答题卡已保存，可对照解析复习。</div></div>
        ${r.early ? `<span class="tag amber" style="margin-top:8px">提前交卷 · 未进行到的板块不计分</span>` : ""}
        <div class="row" style="margin-top:16px;flex-wrap:wrap">
          <button class="btn" data-action="mock-again">${icon("refresh")} 再考一次</button>
          <button class="btn btn-ghost" data-go="dashboard">${icon("home")} 返回首页</button>
        </div>
        ${mockTextReviewHTML(r)}
      </div></div>`;
    }
    const lTotal = r.lAvail == null ? 25 : r.lAvail;
    const rTotal = r.rAvail == null ? 30 : r.rAvail;
    const accL = lTotal ? Math.round((r.lc / lTotal) * 100) : 0, accR = rTotal ? Math.round((r.rc / rTotal) * 100) : 0;
    return `
    <div class="exam-guide">
      <div class="card">
        <div class="result-hero">
          <div class="lbl">参考总分</div>
          <div class="big">${r.estimated}</div>
          <div class="muted small">客观题 ${r.ls + r.rs} / 497 · 主观题按文本规则估分</div>
          ${r.auto ? `<div class="tag amber" style="margin-top:8px">时间到，自动交卷</div>` : ""}
          ${r.early ? `<div class="tag amber" style="margin-top:8px">提前交卷 · 未进行到的板块不计分</div>` : ""}
          ${(r.lAvail < 25 || r.rAvail < 30) ? `<div class="tag amber" style="margin-top:8px">部分题目答案待核：听力 ${r.lAvail}/25、阅读 ${r.rAvail}/30 题可自动批改</div>` : ""}
        </div>
        <div class="result-bars">
          <div class="result-row"><span>听力 ${r.lc}/${lTotal}</span><div class="track"><i style="width:${accL}%"></i></div><span>${r.ls == null ? "—" : r.ls}</span></div>
          <div class="result-row"><span>阅读 ${r.rc}/${rTotal}</span><div class="track"><i style="width:${accR}%"></i></div><span>${r.rs == null ? "—" : r.rs}</span></div>
          <div class="result-row"><span>写作 ${r.writingAnalysis.total}/15</span><div class="track"><i style="width:${Math.min(100, (r.writingAnalysis.total / 15) * 100)}%"></i></div><span>${r.writingWords}词</span></div>
          <div class="result-row"><span>翻译 ${r.translationAnalysis.total}/15</span><div class="track"><i style="width:${Math.min(100, (r.translationAnalysis.total / 15) * 100)}%"></i></div><span>${r.transWords}词</span></div>
        </div>
        <div class="divider"></div>
        <div class="grid g2">
          <div class="pattern"><div class="en">下一步建议</div><div class="zh">${lTotal && rTotal && (r.lc / lTotal < r.rc / rTotal) ? "听力是当前短板：用 Section A 做精听，错题逐句听写。" : "阅读是当前短板：先练仔细阅读定位，再练匹配。"}</div></div>
          <div class="pattern"><div class="en">主观题</div><div class="zh">写作 ${r.writingWords} 词、翻译 ${r.transWords} 词；对照范文检查三段结构、时态和连接词。</div></div>
        </div>
        <div class="row" style="margin-top:16px;flex-wrap:wrap">
          <button class="btn btn-primary" data-action="mock-again">${icon("refresh")} 再考一次</button>
          <button class="btn btn-ghost" data-go="dashboard">${icon("home")} 返回首页</button>
        </div>
        ${mockTextReviewHTML(r)}
      </div>
    </div>`;
  }

  /* ---------------- render / nav ---------------- */

  function setNav(view) {
    const map = { writing: "practice", listening: "practice", reading: "practice", translation: "practice", mockResult: "mock" };
    const active = map[view] || view;
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === active));
  }

  const crumbMap = {
    dashboard: "学习首页", practice: "专题训练", writing: "写作", listening: "听力",
    reading: "阅读", translation: "翻译", library: "历年真题", mock: "模拟考试", translate: "智能翻译",
    mistakes: "错题本", vocab: "表达积累", report: "报告与计划"
  };

  let paperSwitchPending = false;
  const MODULE_VIEW = { writing: "writing", listening: "listening", reading: "reading", translation: "translation" };

  function render() {
    const module = MODULE_VIEW[ui.view];
    const want = module && ui.modulePaper[module];
    if (want && want !== ui.paperId && !paperSwitchPending) {
      paperSwitchPending = true;
      switchPaper(want).finally(() => { paperSwitchPending = false; });
      return;
    }
    setNav(ui.view);
    const cr = $("#crumbs");
    if (cr) cr.innerHTML = `<b>${crumbMap[ui.view] || "Dashboard"}</b>`;
    const root = $("#viewRoot");
    const fn = views[ui.view] || views.dashboard;
    root.innerHTML = fn();
    root.classList.toggle("dashboard-mode", ui.view === "dashboard");
    const badge = $("#mistakeBadge");
    if (badge) badge.textContent = S.mistakes.length;
    if (ui.view === "listening") setTimeout(() => { syncPlayer(); initWaveSeek(); }, 0);
    if (ui.view === "translate") {
      const inp = $("#trInput");
      if (inp) inp.addEventListener("input", () => { $("#trCount").textContent = inp.value.length + " 字符"; });
    }
    updateCountdowns();
  }

  function navigate(view) {
    if (ui.mock && !ui.mock.paused) return;
    stopTimer("w"); stopTimer("t");
    if (["writing", "listening", "reading", "translation"].includes(view)) {
      S.lastModule = { view, time: Date.now() };
      save();
    }
    ui.view = view;
    if (view === "mock") ui.mockResult = null;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    $("#sidebar").classList.remove("open");
  }

  /* ---------------- timers ---------------- */

  function startTimer(kind) {
    const t = ui.timers[kind];
    if (t.running) return;
    t.running = true;
    t.id = setInterval(() => {
      t.left--;
      const el = $("#" + (kind === "w" ? "wTimer" : "tTimer"));
      if (el) {
        el.textContent = fmt(t.left);
        el.classList.toggle("warn", t.left <= 300);
      }
      if (t.left <= 0) {
        stopTimer(kind);
        toast(kind === "w" ? "写作时间到" : "翻译时间到");
      }
    }, 1000);
    render();
  }

  function stopTimer(kind) {
    const t = ui.timers[kind];
    if (t.id) clearInterval(t.id);
    t.id = null;
    t.running = false;
  }

  function resetTimer(kind) {
    stopTimer(kind);
    ui.timers[kind].left = (kind === "w" ? D.writing.minutes : D.translation.minutes) * 60;
    render();
  }

  /* ---------------- audio ---------------- */

  function syncPlayer() {
    const wave = $("#wave");
    if (!wave) return;
    const btn = $("#playBtn");
    if (btn) btn.innerHTML = icon(audio.paused ? "play" : "pause");
    const cur = $("#curTime"), dur = $("#durTime");
    if (cur) cur.textContent = fmt(audio.currentTime);
    if (dur) dur.textContent = isFinite(audio.duration) ? fmt(audio.duration) : "--:--";
    const ratio = audio.duration ? audio.currentTime / audio.duration : 0;
    const bars = wave.children;
    const on = Math.floor(bars.length * ratio);
    for (let i = 0; i < bars.length; i++) bars[i].classList.toggle("on", i <= on);
    $$(".speeds button").forEach((b) => b.classList.toggle("active", Number(b.dataset.rate) === audio.playbackRate));
  }

  function initWaveSeek() {
    const wave = $("#wave");
    if (!wave || wave.dataset.seekBound) return;
    wave.dataset.seekBound = "1";
    let dragging = false;
    const seek = (clientX) => {
      const rect = wave.getBoundingClientRect();
      if (!rect.width || !isFinite(audio.duration)) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      audio.currentTime = ratio * audio.duration;
      syncPlayer();
    };
    wave.addEventListener("pointerdown", (e) => {
      dragging = true;
      try { wave.setPointerCapture(e.pointerId); } catch (_) {}
      seek(e.clientX);
      e.preventDefault();
    });
    wave.addEventListener("pointermove", (e) => { if (dragging) seek(e.clientX); });
    const end = (e) => {
      dragging = false;
      try { wave.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    wave.addEventListener("pointerup", end);
    wave.addEventListener("pointercancel", end);
  }

  audio.addEventListener("timeupdate", syncPlayer);
  audio.addEventListener("loadedmetadata", syncPlayer);
  audio.addEventListener("play", syncPlayer);
  audio.addEventListener("pause", syncPlayer);
  audio.addEventListener("ended", () => {
    if (ui.repeat) { audio.currentTime = 0; audio.play().catch(() => {}); }
  });

  /* ---------------- translation ---------------- */

  const trCache = new Map();

  function detectLang(t) { return /[一-龥]/.test(t) ? "zh" : "en"; }

  function offlineTranslate(text) {
    const words = text.toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/\s+/).filter(Boolean);
    const hits = [];
    words.forEach((w) => { if (D.glossary[w]) hits.push(`${w}：${D.glossary[w]}`); });
    if (!hits.length) return "";
    return "离线词表释义：\n" + hits.slice(0, 12).join("\n");
  }

  async function translateText(text) {
    const t = text.trim();
    if (!t) return "";
    if (trCache.has(t)) return trCache.get(t);
    const lang = detectLang(t);
    const pair = lang === "zh" ? "zh-CN|en" : "en|zh-CN";
    const chunks = [];
    if (t.length <= 420) chunks.push(t);
    else {
      let cur = "";
      t.split(/(?<=[.!?。！？])\s*/).forEach((s) => {
        if ((cur + s).length > 420) { if (cur) chunks.push(cur); cur = s; }
        else cur += s;
      });
      if (cur) chunks.push(cur);
      if (!chunks.length) chunks.push(t.slice(0, 420));
    }
    try {
      const out = [];
      for (const c of chunks.slice(0, 6)) {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(c)}&langpair=${pair}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("http " + res.status);
        const data = await res.json();
        let s = data?.responseData?.translatedText || "";
        if (!s) throw new Error("empty");
        s = s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
        out.push(s);
      }
      const result = out.join(" ");
      trCache.set(t, result);
      return result;
    } catch (e) {
      const off = offlineTranslate(t);
      if (off) return off + "\n\n（网络翻译不可用，以上为本地词表释义）";
      return "翻译服务暂不可用。请检查网络后重试，或在划词弹窗里重试。";
    }
  }

  let selText = "";
  let inlineText = "";
  let inlineType = "word";
  let selRect = null;

  function hideInline() {
    const box = $("#inlineTrans");
    if (box) box.classList.add("hidden");
  }

  function positionInline(rect) {
    const box = $("#inlineTrans");
    if (!box || box.classList.contains("hidden") || !rect) return;
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const left = Math.max(12, Math.min(window.innerWidth - bw - 12, rect.left));
    let top = rect.bottom + 10;
    if (top + bh > window.innerHeight - 12) top = Math.max(12, rect.top - bh - 10);
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
  }

  function syncInlineType() {
    $$("#inlineTrans [data-it-type]").forEach((b) => b.classList.toggle("active", b.dataset.itType === inlineType));
    const add = $("#inlineTrans [data-it=add]");
    if (add) add.textContent = isFav(inlineText) ? "更新归类" : "加入表达库";
  }

  function showInline(text, rect) {
    const box = $("#inlineTrans");
    if (!box) return;
    inlineText = text;
    selRect = rect;
    box.classList.remove("hidden");
    $("#itWord").textContent = text.length > 80 ? text.slice(0, 80) + "…" : text;
    $("#itBody").textContent = "翻译中…";
    $("#itTag").textContent = "";
    const clean = text.trim();
    inlineType = vocabType(clean);
    syncInlineType();
    requestAnimationFrame(() => positionInline(rect));
    const key = clean.toLowerCase();
    const isWord = /^[A-Za-z][A-Za-z'-]*$/.test(clean);
    if (D.glossary[key] || (isWord && D.glossary[key.replace(/[^a-z'-]/g, "")])) {
      const zh = D.glossary[key] || D.glossary[key.replace(/[^a-z'-]/g, "")];
      $("#itBody").textContent = zh;
      $("#itTag").textContent = "本地词表 · 即时";
      requestAnimationFrame(() => positionInline(rect));
      return;
    }
    translateText(text).then((r) => {
      $("#itBody").textContent = r;
      $("#itTag").textContent = /翻译服务暂不可用|离线词表释义|网络翻译不可用/.test(r) ? "离线 / 网络不可用" : "MyMemory";
      requestAnimationFrame(() => positionInline(rect));
    });
  }

  function openDrawer(text) {
    selText = text;
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    $("#selBtn").classList.add("hidden");
    const lang = detectLang(text);
    $("#trLang").textContent = lang === "zh" ? "中文 → EN" : "EN → 中文";
    $("#trSrc").textContent = text;
    $("#trOut").textContent = "翻译中…";
    const trAdd = $("#trAdd");
    if (trAdd) trAdd.checked = isFav(text);
    $("#overlay").classList.remove("hidden");
    $("#drawer").classList.add("open");
    $("#drawer").setAttribute("aria-hidden", "false");
    translateText(text).then((r) => { $("#trOut").textContent = r; });
  }

  function closeDrawer() {
    $("#drawer").classList.remove("open");
    $("#drawer").setAttribute("aria-hidden", "true");
    $("#overlay").classList.add("hidden");
  }

  function initSelection() {
    document.addEventListener("mouseup", (e) => {
      if (e.target.closest && e.target.closest("#selBtn")) return;
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        const btn = $("#selBtn");
        if (!text || text.length < 2 || text.length > 600) { btn.classList.add("hidden"); return; }
        const node = sel.anchorNode;
        const el = node && (node.nodeType === 3 ? node.parentElement : node);
        if (!el || !el.closest("#viewRoot")) { btn.classList.add("hidden"); return; }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect.width && !rect.height) { btn.classList.add("hidden"); return; }
        hideInline();
        selText = text;
        selRect = rect;
        btn.textContent = /^[A-Za-z][A-Za-z'-]*$/.test(text.trim()) ? "查词" : "翻译";
        btn.style.left = `${Math.max(40, Math.min(window.innerWidth - 40, rect.left + rect.width / 2))}px`;
        btn.style.top = `${Math.max(52, rect.top - 8)}px`;
        btn.classList.remove("hidden");
      }, 10);
    });
    document.addEventListener("mousedown", (e) => {
      if (!e.target.closest("#selBtn")) $("#selBtn").classList.add("hidden");
      if (!e.target.closest("#inlineTrans") && !e.target.closest("#selBtn")) hideInline();
    });
    window.addEventListener("scroll", hideInline, { passive: true });
    $("#selBtn").addEventListener("click", () => {
      $("#selBtn").classList.add("hidden");
      if (selText) showInline(selText, selRect);
    });
    $("#itClose").addEventListener("click", hideInline);
    $("#inlineTrans").addEventListener("click", (e) => {
      const tp = e.target.closest("[data-it-type]");
      if (tp) {
        inlineType = tp.dataset.itType;
        syncInlineType();
        const item = S.vocab.find((v) => v.en.toLowerCase() === inlineText.toLowerCase());
        if (item) { item.type = inlineType; save(); toast("归类已更新"); }
        return;
      }
      const b = e.target.closest("[data-it]");
      if (!b) return;
      const act = b.dataset.it;
      const zh = $("#itBody").textContent;
      const item = S.vocab.find((v) => v.en.toLowerCase() === inlineText.toLowerCase());
      if (act === "copy") copyText(zh);
      if (act === "add") {
        if (item) { item.type = inlineType; item.zh = zh; save(); toast("已更新表达"); }
        else addVocab({ en: inlineText, zh, note: `划词 · ${inlineType === "word" ? "词" : inlineType === "sentence" ? "句" : "段"}`, src: "划词", type: inlineType });
        syncInlineType();
      }
      if (act === "drawer") { hideInline(); openDrawer(inlineText); }
    });
  }

  /* ---------------- events ---------------- */

  function bind() {
    $$(".nav-item").forEach((b) => b.addEventListener("click", () => navigate(b.dataset.view)));
    $("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
    const quickTranslate = $("#quickTranslate");
    if (quickTranslate) quickTranslate.addEventListener("click", () => navigate("translate"));
    const settingsBtn = $("#settingsBtn");
    if (settingsBtn) settingsBtn.addEventListener("click", () => openSettings(false));
    const zhRange = $("#fontRangeZh");
    if (zhRange) zhRange.addEventListener("input", () => applyFontScales(Number(zhRange.value) / 100, Number(S.settings.fontScaleEn) || 1));
    const enRange = $("#fontRangeEn");
    if (enRange) enRange.addEventListener("input", () => applyFontScales(Number(S.settings.fontScaleZh) || 1, Number(enRange.value) / 100));
    const fontPop = $("#fontPop");
    if (fontPop) fontPop.addEventListener("click", (e) => {
      if (e.target.closest("[data-font-reset]")) applyFontScales(1, 1);
    });
    initPauseBarDrag();
    document.addEventListener("click", (e) => {
      const opener = e.target.closest("#fontBtn,[data-font-open]");
      if (opener) { toggleFontPop(); return; }
      if (!e.target.closest("#fontPop")) toggleFontPop(false);
    });
    const introBtn = $("#introBtn");
    if (introBtn) introBtn.addEventListener("click", () => openIntro(false));
    const sideUser = $("#sideUser");
    if (sideUser) sideUser.addEventListener("click", () => openSettings(false));
    $("#drawerClose").addEventListener("click", closeDrawer);
    $("#overlay").addEventListener("click", closeDrawer);
    $("#trCopy").addEventListener("click", () => copyText($("#trOut").textContent));
    $("#trAdd").addEventListener("change", (e) => {
      if (e.target.checked) addVocab({ en: selText, zh: $("#trOut").textContent, note: "划词翻译", src: "划词", type: vocabType(selText) });
      else removeVocab(selText);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

    $("#viewRoot").addEventListener("click", (e) => {
      if (!e.target.closest(".paper-picker")) $$(".paper-picker.open").forEach((p) => p.classList.remove("open"));
      const mpick = e.target.closest("[data-mock-pick]");
      if (mpick) {
        if (mpick.dataset.mockPick === "mix") randomMixMock();
        else randomFullMock();
        return;
      }
      const mockOpt = e.target.closest("[data-mock-paper-id]");
      if (mockOpt) {
        mockOpt.closest(".paper-picker")?.classList.remove("open");
        selectMockPaper(mockOpt.dataset.mockPaperId, "manual");
        return;
      }
      const ppToggle = e.target.closest("[data-paper-picker-toggle]");
      if (ppToggle) {
        const picker = ppToggle.closest(".paper-picker");
        const r = ppToggle.getBoundingClientRect();
        picker.classList.toggle("up", window.innerHeight - r.bottom < 380);
        $$(".paper-picker.open").forEach((p) => { if (p !== picker) p.classList.remove("open"); });
        picker.classList.toggle("open");
        return;
      }
      const ppOpt = e.target.closest("[data-module-paper-option]");
      if (ppOpt) {
        const m = ppOpt.dataset.modulePaperOption;
        const id = ppOpt.dataset.paperId;
        ui.modulePaper[m] = id;
        S.settings.modulePaper = { ...(S.settings.modulePaper || {}), [m]: id };
        save();
        ppOpt.closest(".paper-picker")?.classList.remove("open");
        switchPaper(id);
        return;
      }
      const go = e.target.closest("[data-go]");
      if (go) { navigate(go.dataset.go); return; }
      const rate = e.target.closest("[data-rate]");
      if (rate) { ui.rate = Number(rate.dataset.rate); audio.playbackRate = ui.rate; syncPlayer(); return; }
      const pt = e.target.closest("[data-paper-toggle]");
      if (pt) {
        const picker = pt.closest(".pa-picker");
        const r = pt.getBoundingClientRect();
        const spaceBelow = window.innerHeight - r.bottom;
        const spaceAbove = r.top;
        picker.classList.toggle("up", spaceBelow < 200 && spaceAbove > spaceBelow);
        $$(".pa-picker.open").forEach((p) => { if (p !== picker) p.classList.remove("open"); });
        picker.classList.toggle("open");
        return;
      }
      const xl = e.target.closest("[data-extra-l]");
      if (xl) {
        const n = xl.dataset.extraQ, l = xl.dataset.extraL;
        const st = extraState(ui.extraListenId);
        if (st.submitted) return;
        if (st.answers[n] === l) delete st.answers[n];
        else st.answers[n] = l;
        const row = xl.closest(".pa-row");
        if (row) $$("[data-extra-l]", row).forEach((b) => b.classList.toggle("sel", b.dataset.extraL === st.answers[n]));
        save(); return;
      }
      if (e.target.closest("[data-extra-submit]")) { submitExtraListening(); return; }
      if (e.target.closest("[data-extra-reset]")) { S.extraListenSets[ui.extraListenId] = { answers: {}, submitted: false }; save(); render(); return; }
      const pl = e.target.closest("[data-paper-l]");
      if (pl) {
        const key = pl.dataset.paperKey, n = pl.dataset.paperQ, l = pl.dataset.paperL;
        const st = paperState(key);
        if (st.submitted) return;
        if (st.answers[n] === l) delete st.answers[n];
        else st.answers[n] = l;
        const row = pl.closest(".pa-row");
        if (row) $$("[data-paper-l]", row).forEach((b) => b.classList.toggle("sel", b.dataset.paperL === st.answers[n]));
        const picker = pl.closest(".pa-picker");
        if (picker) {
          picker.classList.remove("open");
          const b = picker.querySelector(".pa-picker-btn");
          if (b) b.innerHTML = `${st.answers[n] || "选择"} <span style="float:right;color:var(--muted-2)">▾</span>`;
          $$(".pa-menu button", picker).forEach((x) => x.classList.toggle("sel", x.dataset.paperL === st.answers[n]));
        }
        save();
        return;
      }
      const ps = e.target.closest("[data-paper-submit]");
      if (ps) { submitPaper(ps.dataset.paperSubmit); return; }
      const pr = e.target.closest("[data-paper-reset]");
      if (pr) {
        S.paper[pr.dataset.paperReset] = { answers: {}, submitted: false };
        save(); render(); return;
      }
      const opt = e.target.closest(".opt");
      if (opt) { selectOption(opt); return; }
      const act = e.target.closest("[data-action]");
      if (!act) return;
      handleAction(act.dataset.action, act, e);
    });

    $("#viewRoot").addEventListener("input", (e) => {
      if (e.target.id === "writingEditor") {
        S.writing.draft = e.target.value;
        const c = $("#wCount"); if (c) c.textContent = countWords(e.target.value) + " words";
        if (ui.aiScores.writing || ui.aiErrors.writing) {
          delete ui.aiScores.writing; delete ui.aiErrors.writing;
          refreshAiPanel("writing", "writing", e.target.value);
        }
        save();
      }
      if (e.target.id === "transEditor") {
        S.translation.draft = e.target.value;
        const c = $("#tCount"); if (c) c.textContent = countWords(e.target.value) + " words";
        if (ui.aiScores.translation || ui.aiErrors.translation) {
          delete ui.aiScores.translation; delete ui.aiErrors.translation;
          refreshAiPanel("translation", "translation", e.target.value);
        }
        save();
      }
      if (e.target.id === "trInput") {
        const c = $("#trCount"); if (c) c.textContent = e.target.value.length + " 字符";
      }
      if (e.target.id === "vocabSearch") {
        ui.vocabQuery = e.target.value;
        // avoid full re-render while typing: filter cards directly
        const q = e.target.value.toLowerCase();
        $$(".vocab-card").forEach((c) => {
          const en = (c.querySelector(".en")?.textContent || "").toLowerCase();
          const zh = c.querySelector(".zh")?.textContent || "";
          c.style.display = (!q || en.includes(q) || zh.includes(e.target.value)) ? "" : "none";
        });
      }
      if (e.target.id === "volRange") audio.volume = Number(e.target.value);
    });

    $("#viewRoot").addEventListener("change", (e) => {
      if (e.target.id === "paperSelect") { switchPaper(e.target.value); return; }
      if (e.target.dataset.modulePaper) {
        const m = e.target.dataset.modulePaper;
        ui.modulePaper[m] = e.target.value;
        S.settings.modulePaper = { ...(S.settings.modulePaper || {}), [m]: e.target.value };
        save();
        switchPaper(e.target.value);
        return;
      }
      if (e.target.id === "volRange") audio.volume = Number(e.target.value);
      if (e.target.matches("[data-paper-select]")) {
        const key = e.target.dataset.paperKey;
        const n = e.target.dataset.paperSelect;
        const st = paperState(key);
        if (st.submitted) return;
        if (e.target.value) st.answers[n] = e.target.value;
        else delete st.answers[n];
        save();
      }
    });
  }

  async function handleAction(action, el, e) {
    switch (action) {
      case "fav":
        addVocab({ en: el.dataset.en, zh: el.dataset.zh, note: el.dataset.note, src: el.dataset.src });
        el.classList.add("on");
        break;

      /* writing */
      case "w-toggle": ui.timers.w.running ? (stopTimer("w"), render()) : startTimer("w"); break;
      case "w-reset": resetTimer("w"); break;
      case "w-reveal": ui.wRevealed = true; render(); toast("参考答案已解锁"); break;
      case "w-check": {
        ui.scoreView.writing = true;
        const box = $("#wFeedback");
        if (box) box.innerHTML = scoreDuoHTML("writing", S.writing.draft);
        if (S.writing.draft.trim()) recordResult("writing", 0, 1);
        save();
        break;
      }
      case "w-ai": {
        ui.scoreView.writing = true;
        const box = $("#wFeedback");
        if (box) box.innerHTML = scoreDuoHTML("writing", S.writing.draft);
        if (S.writing.draft.trim()) recordResult("writing", 0, 1);
        save();
        runAiScore("writing", "writing", S.writing.draft, { context: { promptEn: D.writing.promptEn, promptZh: D.writing.promptZh, keyPoints: D.writing.keyPoints, reference: (D.writing.model || []).join(" ") } });
        break;
      }
      case "w-compare": ui.wCompare = !ui.wCompare; if (!ui.wRevealed) ui.wRevealed = true; render(); break;
      case "w-tab": ui.wTab = el.dataset.tab; render(); break;

      /* translation */
      case "t-toggle": ui.timers.t.running ? (stopTimer("t"), render()) : startTimer("t"); break;
      case "t-reset": resetTimer("t"); break;
      case "t-reveal": ui.tRevealed = true; render(); toast("参考译文已解锁"); break;
      case "t-compare": ui.tCompare = !ui.tCompare; if (!ui.tRevealed) ui.tRevealed = true; render(); break;
      case "t-check": {
        ui.scoreView.translation = true;
        const box = $("#tFeedback"); if (box) box.innerHTML = scoreDuoHTML("translation", S.translation.draft);
        if (S.translation.draft.trim()) { recordResult("translation", 0, 1); save(); }
        break;
      }
      case "t-ai": {
        ui.scoreView.translation = true;
        const box = $("#tFeedback"); if (box) box.innerHTML = scoreDuoHTML("translation", S.translation.draft);
        if (S.translation.draft.trim()) { recordResult("translation", 0, 1); save(); }
        const ctx = { promptZh: D.translation.promptZh, reference: D.translation.reference };
        runAiScore("translation", "translation", S.translation.draft, { context: ctx });
        break;
      }
      case "ai-config":
        openSettings(false);
        break;
      case "ai-score": {
        const kind = el.dataset.aiKind === "translation" ? "translation" : "writing";
        const key = el.dataset.aiKey || kind;
        if (key.indexOf("mock-stage-") === 0) {
          const M = mockData();
          const text = kind === "writing" ? ((ui.mock && ui.mock.writing) || "") : ((ui.mock && ui.mock.translation) || "");
          const context = kind === "writing"
            ? { promptEn: M.writing.promptEn, promptZh: M.writing.promptZh, keyPoints: M.writing.keyPoints || [], reference: (M.writing.model || []).join(" ") }
            : { promptZh: M.translation.promptZh, reference: M.translation.reference || "" };
          runAiScore(kind, key, text, { context });
        } else if (key.indexOf("mock-") === 0) {
          const r = ui.mockResult || {};
          const text = kind === "writing" ? (r.writingText || "") : (r.translationText || "");
          const context = kind === "writing" ? (r.writingContext || {}) : (r.translationContext || {});
          runAiScore(kind, key, text, { context });
        } else {
          const text = kind === "writing" ? S.writing.draft : S.translation.draft;
          const context = kind === "writing"
            ? { promptEn: D.writing.promptEn, promptZh: D.writing.promptZh, keyPoints: D.writing.keyPoints, reference: (D.writing.model || []).join(" ") }
            : { promptZh: D.translation.promptZh, reference: D.translation.reference };
          runAiScore(kind, key, text, { context });
        }
        break;
      }
      case "t-tab": ui.tTab = el.dataset.tab; render(); break;

      /* listening */
      case "l-sec": ui.listeningSection = el.dataset.sec; render(); break;
      case "l-set": ui.listenSet = el.dataset.set; render(); break;
      case "l-extra-set": ui.extraListenId = el.dataset.id; render(); break;
      case "l-transcript": ui.showTranscript = !ui.showTranscript; render(); break;
      case "l-submit": submitListening(); break;
      case "l-reset": resetListeningSection(); break;

      /* reading */
      case "r-type": ui.readingType = el.dataset.type; render(); break;
      case "r-submit": submitReading(); break;
      case "r-reset": resetReadingType(); break;

      /* listening stems (exam mode) */
      case "stem-toggle": {
        const n = el.dataset.qn;
        const card = el.closest(".q-card");
        const stem = card ? card.querySelector(".q-stem") : null;
        if (!stem) break;
        const willHide = !stem.classList.contains("off");
        stem.classList.toggle("off", willHide);
        ui.showStems[n] = !willHide;
        el.classList.toggle("on", !willHide);
        el.innerHTML = icon(willHide ? "eye" : "eye-off");
        el.title = willHide ? "显示题干" : "隐藏题干";
        break;
      }

      /* marking */
      case "mark": {
        const st = el.dataset.module === "listening" ? S.listening : S.reading;
        const n = el.dataset.qn;
        st.marked[n] = !st.marked[n];
        el.classList.toggle("on", st.marked[n]);
        save();
        break;
      }

      /* audio */
      case "audio-toggle": if (audio.paused) audio.play().catch(() => {}); else audio.pause(); break;
      case "audio-back": audio.currentTime = Math.max(0, audio.currentTime - 15); syncPlayer(); break;
      case "audio-fwd": audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); syncPlayer(); break;
      case "audio-repeat": ui.repeat = !ui.repeat; el.classList.toggle("btn-primary", ui.repeat); el.classList.toggle("btn-ghost", !ui.repeat); break;

      /* translator */
      case "tr-run": runAssistant(); break;
      case "tr-clear": { const i = $("#trInput"); if (i) i.value = ""; $("#trCount").textContent = "0 字符"; $("#trResult").textContent = "翻译结果会显示在这里。"; $("#trResult").classList.add("empty"); break; }
      case "tr-copy-result": copyText($("#trResult").textContent); break;
      case "tr-save": { const src = $("#trInput").value.trim(); const out = $("#trResult").textContent; if (src) addVocab({ en: src, zh: out, note: "整句翻译", src: "翻译" }); break; }
      case "tr-history": { const h = ui.trHistory[Number(el.dataset.i)]; if (h) { $("#trInput").value = h.src; $("#trResult").textContent = h.out; $("#trResult").classList.remove("empty"); $("#trCount").textContent = h.src.length + " 字符"; } break; }

      /* mistakes */
      case "m-filter": ui.mistakeFilter = el.dataset.f; render(); break;
      case "m-master": S.mistakes = S.mistakes.filter((m) => m.id !== el.dataset.id); save(); render(); toast("已标记掌握"); break;
      case "m-delete": {
        confirmBox("删除这道错题？", "删除后不会再出现在错题本里，原有的答题和成绩记录不受影响。", () => {
          S.mistakes = S.mistakes.filter((m) => m.id !== el.dataset.id);
          save(); render(); toast("已删除错题");
        }, "删除");
        break;
      }
      case "m-retry": navigate(el.dataset.module === "listening" ? "listening" : "reading"); break;

      /* vocab */
      case "v-filter": ui.vocabFilter = el.dataset.f; render(); break;
      case "v-type": ui.vocabType = el.dataset.f; render(); break;
      case "v-del": S.vocab = S.vocab.filter((v) => v.en !== el.dataset.en); save(); render(); break;
      case "v-add": addVocabModal(); break;

      case "plan-ai": generateAiPlan(); break;
      case "plan-local": generateLocalPlan(); break;

      case "reset-data":
        confirmBox("清空学习数据？", "会删除答题记录、错题、表达本和作文草稿，无法恢复。", () => {
          try { localStorage.removeItem(KEY); } catch (e) {}
          location.reload();
        }, "清空");
        break;

      /* library */
      case "lib-mock": {
        const id = el.dataset.id;
        const x = LIB_SETS.find((s) => `${s.year}-${s.month}-${s.set}` === id);
        if (!x) { toast("该套试卷文件缺失"); break; }
        const textMeta = (window.CET4_TEXT_PAPERS || []).find((p) => p.year === x.year && p.month === x.month && p.set === x.set);
        if (textMeta) {
          if (textMeta.id !== ui.paperId) await switchPaper(textMeta.id);
          ui.mockData = D;
          ui.mockPaperId = textMeta.id;
          ui.mockKind = "manual";
          ui.mockSources = null;
          ui.mockPinned = true;
          ui.mockNoSeed = false;
          syncMockMeta();
          ui.mockResult = null;
          navigate("mock");
          break;
        }
        const isFirst = id === "2026-6-1";
        ui.mockPaper = {
          paper: isFirst ? "../2026.6四级真题第1套.pdf" : x.paper,
          analysis: isFirst ? "../2026.6四级解析第1套.pdf" : (x.analysis || ""),
          title: `${x.label} 第 ${x.set} 套`,
          hasKey: isFirst,
          pages: isFirst ? 31 : 0,
          imgDir: "assets/paper-2026-06-1/"
        };
        ui.mockResult = null;
        navigate("mock");
        break;
      }

      /* mock */
      case "mock-start": startMock(); break;
      case "mock-again": ui.mockResult = null; ui.mockNoSeed = true; render(); break;
      case "mock-clear": ui.mockResult = null; render(); break;
    }
  }

  function selectOption(opt) {
    const module = opt.dataset.module;
    const n = opt.dataset.qn;
    const l = opt.dataset.letter;
    const st = module === "listening" ? S.listening : S.reading;
    const done = module === "listening" ? !!S.listening.submittedSec[ui.listeningSection] : (S.reading.submittedTypes[ui.readingType] || false);
    if (done) return;
    if (st.answers[n] === l) delete st.answers[n];
    else st.answers[n] = l;
    const card = opt.closest(".q-card");
    $$(".opt", card).forEach((o) => o.classList.toggle("sel", o.dataset.letter === st.answers[n]));
    save();
  }

  function submitExtraListening() {
    const sets = window.CET4_EXTRA_LISTENING || [];
    const set = sets.find((s) => s.id === ui.extraListenId) || sets[0];
    const st = set ? extraState(set.id) : null;
    if (!set || !st || st.submitted) return;
    st.submitted = true;
    let c = 0;
    set.questions.forEach((q) => {
      const u = st.answers[q.n];
      if (u === q.answer) c++;
      else if (u) addMistake({ module: "listening", n: q.n, stem: q.stem || `听力第 ${q.n} 题`, your: u, correct: q.answer, explain: "", source: "2026.6 第2套 · 原卷" });
    });
    recordResult("listening", c, 25);
    save(); render();
    toast(`${c}/25`);
  }

  function submitListening() {
    const sec = listeningSectionData();
    const qs = sec.questions || [];
    if (S.listening.submittedSec[sec.id]) return;
    const answered = qs.filter((q) => S.listening.answers[q.n]).length;
    confirmBox("提交听力答案？", `已答 ${answered}/${qs.length} 题，未答 ${qs.length - answered} 题。提交后立即批改。`, () => {
      S.listening.submittedSec[sec.id] = true;
      if (sec.id === "A") S.listening.submitted = true;
      let c = 0;
      const available = qs.filter((q) => q.answer).length;
      qs.forEach((q) => {
        const u = S.listening.answers[q.n];
        if (q.answer && u === q.answer) c++;
        else if (u && q.answer) addMistake({ module: "listening", n: q.n, stem: q.stem, your: u, correct: q.answer, explain: q.explain, source: `${D.mock.title} · Section A` });
      });
      if (available) recordResult("listening", c, available);
      save(); render();
      toast(`听力 ${c}/${available || qs.length}${available < qs.length ? `（${qs.length - available} 题待核）` : ""}`);
    }, "提交");
  }

  function submitReading() {
    const type = readingTypeData();
    const qs = type.questions || [];
    if (S.reading.submittedTypes[type.id]) return;
    const answered = qs.filter((q) => S.reading.answers[q.n]).length;
    confirmBox("提交阅读答案？", `已答 ${answered}/${qs.length} 题，未答 ${qs.length - answered} 题。提交后立即批改。`, () => {
      S.reading.submittedTypes[type.id] = true;
      if (type.id === "careful") S.reading.submitted = true;
      let c = 0;
      const available = qs.filter((q) => q.answer).length;
      qs.forEach((q) => {
        const u = S.reading.answers[q.n];
        if (q.answer && u === q.answer) c++;
        else if (u && q.answer) addMistake({ module: "reading", n: q.n, stem: q.stem, your: u, correct: q.answer, explain: q.explain, source: `${D.mock.title} · 仔细阅读` });
      });
      if (available) recordResult("reading", c, available);
      save(); render();
      toast(`阅读 ${c}/${available || qs.length}${available < qs.length ? `（${qs.length - available} 题待核）` : ""}`);
    }, "提交");
  }

  function submitPaper(key) {
    const sec = findPaperSection(key);
    const st = paperState(key);
    if (!sec || st.submitted) return;
    const module = key[0] === "l" ? "listening" : "reading";
    st.submitted = true;
    let c = 0;
    const available = sec.questions.filter((q) => q.answer).length;
    sec.questions.forEach((q) => {
      const u = st.answers[q.n];
      if (q.answer && u === q.answer) c++;
      else if (u && q.answer) addMistake({ module, n: q.n, stem: q.stem || `第 ${q.n} 题`, your: u, correct: q.answer, explain: q.explain, source: D.mock.title });
    });
    if (available) recordResult(module, c, available);
    save(); render();
    toast(`${c}/${available || sec.questions.length}`);
  }

  function resetListeningSection() {
    const sec = listeningSectionData();
    (sec.questions || []).forEach((q) => { delete S.listening.answers[q.n]; });
    S.listening.submittedSec[sec.id] = false;
    if (sec.id === "A") S.listening.submitted = false;
    save(); render();
  }

  function resetReadingType() {
    const type = readingTypeData();
    (type.questions || []).forEach((q) => { delete S.reading.answers[q.n]; });
    S.reading.submittedTypes[type.id] = false;
    if (type.id === "careful") S.reading.submitted = false;
    save(); render();
  }

  function resetModule(m) {
    const st = S[m];
    st.answers = {}; st.submitted = false; st.marked = {};
    save(); render();
  }

  function aiConfig() {
    return (S.settings && S.settings.ai) || { enabled: false, endpoint: "", model: "", key: "" };
  }

  function aiReady() {
    const a = aiConfig();
    return !!(a.enabled && String(a.endpoint || "").trim() && String(a.model || "").trim());
  }

  function aiChatUrl(endpoint) {
    const raw = String(endpoint || "").trim().replace(/\/+$/, "");
    if (!raw) return "";
    if (/\/chat\/completions$/i.test(raw)) return raw;
    if (/\/v1$/i.test(raw)) return raw + "/chat/completions";
    return raw + "/v1/chat/completions";
  }

  async function testAiConnection(btn) {
    const endpoint = (($("#setAiEndpoint") && $("#setAiEndpoint").value) || "").trim();
    const model = (($("#setAiModel") && $("#setAiModel").value) || "").trim();
    const key = (($("#setAiKey") && $("#setAiKey").value) || "").trim();
    const status = $("#aiTestStatus");
    const setStatus = (msg, cls = "") => {
      if (!status) return;
      status.textContent = msg;
      status.className = "ai-test-status" + (cls ? " " + cls : "");
    };
    if (!endpoint || !model) {
      setStatus("先填写接口地址和模型，再测试连接。", "err");
      return;
    }
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "连接中…";
    setStatus("正在请求接口，请稍候…");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (key) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(aiChatUrl(endpoint), {
        method: "POST",
        headers,
        body: JSON.stringify({ model, messages: [{ role: "user", content: "只回复 OK" }], temperature: 0 }),
        signal: controller.signal
      });
      if (!res.ok) {
        const detail = (await res.text()).replace(/\s+/g, " ").slice(0, 120);
        let hint = `接口返回 ${res.status}`;
        if (res.status === 401) hint = "Key 无效或填错，请重新复制 Key";
        else if (res.status === 403) hint = "Key 没有权限，或当前网络/IP 被服务商拒绝；Groq/Google 在国内常见，请改用硅基流动或 Ollama";
        else if (res.status === 404) hint = "接口地址或模型名不对，请点“填入”重新填";
        else if (res.status === 429) hint = "免费额度或频率超限，请稍后再试";
        throw new Error(hint + (detail ? `（${detail}）` : ""));
      }
      const data = await res.json();
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!content) throw new Error("接口有响应，但返回格式不是 OpenAI Chat Completions");
      setStatus("连接成功，可以点“保存设置”了。", "ok");
      toast("AI 接口连接成功");
    } catch (err) {
      const msg = err && err.name === "AbortError"
        ? "连接超时（30 秒），请检查网络或接口地址"
        : (err && err.message === "Failed to fetch"
          ? "无法连接：检查网络、接口地址，或服务商是否允许浏览器跨域"
          : (err && err.message) || "连接失败");
      setStatus(msg, "err");
    } finally {
      clearTimeout(timer);
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function aiList(value, limit = 6) {
    const list = Array.isArray(value) ? value : (value ? [value] : []);
    return list.map((x) => String(x == null ? "" : x).trim()).filter(Boolean).slice(0, limit);
  }

  function aiScoreInnerHTML(kind, text, opts = {}) {
    const key = opts.key || kind;
    const label = kind === "writing" ? "写作" : "翻译";
    const cfg = aiConfig();
    const result = ui.aiScores[key];
    const loading = ui.aiLoading[key];
    const error = ui.aiErrors[key];
    const hasText = !!String(text || "").trim();
    const button = (action, labelText, primary = false) => `<button class="btn btn-sm ${primary ? "btn-primary" : ""}" data-action="${action}" data-ai-kind="${kind}" data-ai-key="${key}" ${hasText || action === "ai-config" ? "" : "disabled"}>${labelText}</button>`;
    if (!aiReady()) {
      return `<div class="ai-head"><div><div class="ai-kicker">AI 评分</div><div class="ai-title">接入 API 后对比评分</div></div><span class="tag purple">可选</span></div>
        <p class="ai-copy">本地规则分不联网；AI 分使用你配置的接口，适合给写作和翻译更具体的反馈。Key 只保存在本机。</p>
        <div class="ai-actions"><button class="btn btn-sm btn-primary" data-action="ai-config">${icon("grid")} 配置接口</button></div>`;
    }
    if (loading) {
      return `<div class="ai-head"><div><div class="ai-kicker">AI 评分</div><div class="ai-title">${label} AI 评分中</div></div><span class="ai-spinner"></span></div><p class="ai-copy">正在调用 ${esc(cfg.model)}，通常需要几秒。</p>`;
    }
    if (error) {
      return `<div class="ai-head"><div><div class="ai-kicker">AI 评分</div><div class="ai-title">AI 评分失败</div></div><span class="tag amber">未完成</span></div>
        <div class="ai-error">${esc(error)}</div>
        <div class="ai-actions">${button("ai-score", `${icon("refresh")} 重试`, true)}<button class="btn btn-sm btn-ghost" data-action="ai-config">${icon("grid")} 修改配置</button></div>`;
    }
    if (!result) {
      return `<div class="ai-head"><div><div class="ai-kicker">AI 评分</div><div class="ai-title">${label} · API 评分</div></div><span class="tag purple">${esc(cfg.model)}</span></div>
        <p class="ai-copy">${hasText ? "用你配置的接口生成内容、结构、语言和修改建议；结果仅供参考。" : `先完成${label}内容再评分。`}</p>
        <div class="ai-actions">${button("ai-score", `${icon("spark")} 开始 AI 评分`, true)}<button class="btn btn-sm btn-ghost" data-action="ai-config">${icon("grid")} 接口设置</button></div>`;
    }
    const dims = kind === "writing"
      ? [["内容", "content", 4], ["结构", "structure", 4], ["语言", "language", 4], ["规范", "mechanics", 3]]
      : [["内容", "content", 6], ["语言", "language", 5], ["流畅", "fluency", 4]];
    const score = Math.max(0, Math.min(15, Number(result.score) || 0));
    const listHTML = (title, arr, cls) => arr.length ? `<div class="ai-section"><b>${title}</b>${arr.map((x) => `<div class="ai-line ${cls}">${esc(x)}</div>`).join("")}</div>` : "";
    return `<div class="ai-head"><div><div class="ai-kicker">AI 评分 · 参考</div><div class="sc-total">${score % 1 ? score.toFixed(1) : score}<span>/15</span></div></div><span class="tag purple">${esc(result.model || cfg.model)}</span></div>
      <div class="sc-dims">${dims.map(([name, k, max]) => {
        const v = Math.max(0, Math.min(max, Number(result.dimensions && result.dimensions[k]) || 0));
        return `<div class="sc-dim"><span>${name}</span><div class="sc-bar"><i style="width:${Math.round((v / max) * 100)}%"></i></div><b>${v}/${max}</b></div>`;
      }).join("")}</div>
      ${listHTML("做得好的地方", aiList(result.strengths), "ok")}
      ${listHTML("需要改进", aiList(result.issues), "warn")}
      ${listHTML("下一步建议", aiList(result.suggestions), "tip")}
      ${result.revised ? `<details class="ai-revised"><summary>查看 AI 修改稿</summary><div>${esc(result.revised).replace(/\n/g, "<br>")}</div></details>` : ""}
      <div class="ai-note">AI 评分由 ${esc(result.model || cfg.model)} 生成，仅供参考，不是官方阅卷分数。</div>`;
  }

  function aiScorePanelHTML(kind, text, opts = {}) {
    const key = opts.key || kind;
    return `<div class="ai-card" id="aiPanel-${esc(key)}">${aiScoreInnerHTML(kind, text, opts)}</div>`;
  }

  function refreshAiPanel(kind, key, text, opts = {}) {
    const box = document.getElementById(`aiPanel-${key}`);
    if (box) box.innerHTML = aiScoreInnerHTML(kind, text, { ...opts, key });
  }

  function scoreDuoHTML(kind, text, opts = {}) {
    const local = opts.analysis || (kind === "writing" ? analyzeWriting(text) : analyzeTranslation(text));
    const key = opts.key || kind;
    return `<div class="score-duo">
      <div class="score-pane"><div class="score-pane-label">${icon("check")} 本地规则判分</div>${scorecardHTML(local, kind)}</div>
      <div class="score-pane"><div class="score-pane-label">${icon("spark")} API AI 评分</div>${aiScorePanelHTML(kind, text, { ...opts, key })}</div>
    </div>`;
  }

  function buildAiPrompt(kind, text, context = {}) {
    const isWriting = kind === "writing";
    const rubric = isWriting
      ? "按四级写作 15 分制：内容 4 分、结构 4 分、语言 4 分、规范 3 分。"
      : "按四级翻译 15 分制：内容 6 分、语言 5 分、流畅 4 分。";
    const schema = isWriting
      ? '{"score":0-15,"dimensions":{"content":0-4,"structure":0-4,"language":0-4,"mechanics":0-3},"strengths":["..."],"issues":["..."],"suggestions":["..."],"revised":"..."}'
      : '{"score":0-15,"dimensions":{"content":0-6,"language":0-5,"fluency":0-4},"strengths":["..."],"issues":["..."],"suggestions":["..."],"revised":"..."}';
    const task = isWriting
      ? `题目英文：${context.promptEn || ""}\n题目中文：${context.promptZh || ""}\n题目关键词：${(context.keyPoints || []).join(" / ")}\n参考范文：${String(context.reference || "").slice(0, 2600)}`
      : `中文原文：${context.promptZh || ""}\n参考译文：${String(context.reference || "").slice(0, 2600)}`;
    return [
      "你是严谨的大学英语四级阅卷老师。只输出一个合法 JSON 对象，不要 markdown 代码块，不要解释。",
      "评分要严格、具体、公平；不要虚构学生原文没有的内容。issues 尽量引用原文片段并说明原因，suggestions 要可执行。",
      rubric,
      task,
      `<student_text>\n${String(text || "").slice(0, 8000)}\n</student_text>`,
      `请只返回以下结构的 JSON：${schema}`
    ].join("\n\n");
  }

  function normalizeAiResult(raw, kind) {
    if (!raw || typeof raw !== "object") throw new Error("接口没有返回 JSON 结果");
    const score = Number(raw.score);
    if (!Number.isFinite(score)) throw new Error("AI 结果缺少 score 字段");
    const dims = raw.dimensions && typeof raw.dimensions === "object" ? raw.dimensions : {};
    const clamp = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
    const dimensions = kind === "writing"
      ? { content: clamp(dims.content, 4), structure: clamp(dims.structure, 4), language: clamp(dims.language, 4), mechanics: clamp(dims.mechanics, 3) }
      : { content: clamp(dims.content, 6), language: clamp(dims.language, 5), fluency: clamp(dims.fluency, 4) };
    return {
      score: Math.max(0, Math.min(15, Math.round(score * 10) / 10)),
      dimensions,
      strengths: aiList(raw.strengths),
      issues: aiList(raw.issues),
      suggestions: aiList(raw.suggestions),
      revised: String(raw.revised || raw.corrected || "").trim().slice(0, 5000)
    };
  }

  async function runAiScore(kind, key, text, opts = {}) {
    const value = String(text || "").trim();
    if (!value) { toast(kind === "writing" ? "先写作文再评分" : "先写译文再评分"); return; }
    if (!aiReady()) { openSettings(false); toast("先配置并启用 AI 接口"); return; }
    if (ui.aiLoading[key]) return;
    const cfg = aiConfig();
    ui.aiLoading[key] = true;
    ui.aiErrors[key] = "";
    refreshAiPanel(kind, key, text, opts);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (cfg.key) headers.Authorization = `Bearer ${cfg.key}`;
      const res = await fetch(aiChatUrl(cfg.endpoint), {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: cfg.model,
          messages: [
            { role: "system", content: "你是大学英语四级阅卷老师，只返回合法 JSON，不要输出 markdown 或额外解释。" },
            { role: "user", content: buildAiPrompt(kind, value, opts.context || {}) }
          ],
          temperature: 0.2
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        const detail = (await res.text()).replace(/\s+/g, " ").slice(0, 180);
        let hint = `接口返回 ${res.status}`;
        if (res.status === 401) hint = "Key 无效或填错";
        else if (res.status === 403) hint = "403：Key 没权限，或当前网络/IP 被服务商拒绝";
        else if (res.status === 404) hint = "接口地址或模型名不对";
        else if (res.status === 429) hint = "免费额度或频率超限";
        throw new Error(`${hint}${detail ? "：" + detail : ""}`);
      }
      const data = await res.json();
      let content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (Array.isArray(content)) content = content.map((x) => x && (x.text || x.content) || "").join("");
      if (typeof content !== "string" || !content.trim()) throw new Error("接口没有返回可读的评分内容");
      const clean = content.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
      const start = clean.indexOf("{"), end = clean.lastIndexOf("}");
      if (start < 0 || end <= start) throw new Error("AI 返回内容不是 JSON，请检查模型是否按格式输出");
      let parsed;
      try { parsed = JSON.parse(clean.slice(start, end + 1)); }
      catch (e) { throw new Error("AI 返回的 JSON 无法解析，请重试或换一个模型"); }
      const normalized = normalizeAiResult(parsed, kind);
      ui.aiScores[key] = { ...normalized, model: cfg.model };
      ui.aiMeta[key] = { model: cfg.model, at: Date.now() };
    } catch (err) {
      const msg = err && err.name === "AbortError"
        ? "请求超时（60 秒），请检查网络或接口"
        : (err && err.message === "Failed to fetch"
          ? "无法连接接口，可能是地址错误、密钥无效或浏览器跨域被拦截"
          : (err && err.message) || "AI 评分失败");
      ui.aiErrors[key] = msg;
    } finally {
      clearTimeout(timer);
      ui.aiLoading[key] = false;
      refreshAiPanel(kind, key, text, opts);
    }
  }

  function scorecardHTML(r, kind) {
    const dims = kind === "writing"
      ? [["内容", r.content, 4], ["结构", r.structure, 4], ["语言", r.language, 4], ["规范", r.mechanics, 3]]
      : [["内容", r.content, 6], ["语言", r.language, 5], ["流畅", r.fluency, 4]];
    return `<div class="scorecard">
      <div class="sc-head">
        <div><div class="sc-k">规则评分 · 参考</div><div class="sc-total">${r.total}<span>/15</span></div></div>
        <div class="sc-est">约 ${Math.min(106.5, Math.round((r.total / 15) * 106.5 * 10) / 10)} / 106.5</div>
      </div>
      <div class="sc-dims">${dims.map(([name, v, max]) => `<div class="sc-dim"><span>${name}</span><div class="sc-bar"><i style="width:${Math.round((v / max) * 100)}%"></i></div><b>${v}/${max}</b></div>`).join("")}</div>
      <div class="sc-issues">${r.issues.map(([k, t]) => `<div class="fb-row ${k}"><b>${k === "ok" ? "通过" : k === "warn" ? "注意" : "问题"}</b><span>${esc(t)}</span></div>`).join("")}</div>
      <div class="sc-note">基于字数、结构、关键词覆盖、连接词、句长、拼写和基础语法规则的参考分，不是官方阅卷分数。</div>
    </div>`;
  }

  function getDictionary() {
    if (window.__cet4Dict) return window.__cet4Dict;
    const base = `a about above after again against all am an and any apparent are as at be because become been before being below between both but by can could did do does doing down during each few for from further grand had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves behave method methods society societies modern moral china chinese english september teacher teachers student students school university campus robot robots learning research delivery security efficiency convenience technology development important improve knowledge status ancient ceremony traditional virtue respect various apparent grand whole life carry saying become teach teaches held set show respect respecting traditional virtue ancient status ceremony knowledge principles imparts solemn designated various methods societies modern moral behave themselves man like believe time hold social order high first people world year use`;
    const extra = [];
    try {
      extra.push(D.translation.reference, D.translation.simple, D.writing.model.join(" "));
      (D.translation.vocab || []).forEach((v) => extra.push(v.en));
      (D.translation.collocations || []).forEach((v) => extra.push(v.en));
      (D.writing.vocab || []).forEach((v) => extra.push(v.en));
      (D.writing.patterns || []).forEach((v) => extra.push(v.en));
    } catch (e) {}
    const set = new Set(base.split(/\s+/).filter(Boolean));
    extra.join(" ").toLowerCase().match(/[a-z][a-z'-]*/g)?.forEach((w) => set.add(w.replace(/'s$/, "")));
    window.__cet4Dict = set;
    return set;
  }

  function spellUnknown(text) {
    const dict = getDictionary();
    const tokens = text.match(/[A-Za-z][A-Za-z'-]*/g) || [];
    const out = [];
    tokens.forEach((raw) => {
      const w = raw.toLowerCase().replace(/'s$/, "");
      if (w.length > 2 && !dict.has(w)) out.push(raw);
    });
    return [...new Set(out)];
  }

  function commonGrammarErrors(text) {
    const errs = [];
    if (/\bi\s/.test(text)) errs.push("小写 i 应为 I");
    if (/\ba\s+[aeiou]/i.test(text)) errs.push("a 后接元音开头的词，可能应为 an");
    if (/\b(\w+)\s+\1\b/i.test(text)) errs.push("重复词");
    if (/\b(china|chinese|english|september)\b/.test(text)) errs.push("专有名词未大写（China / Chinese / English / September）");
    if (/\b(a|an|the|this|that|he|she|it|one|man|woman|student|teacher)\s+(become|teach|hold|set|show|have|be)\b/i.test(text)) errs.push("主谓一致：第三人称单数动词加 -s");
    if (/\bbehave\s+themselves\b/i.test(text)) errs.push("behave 一般不加 themselves");
    if (/\bthe\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\s+of\s+each\s+year\b/i.test(text)) errs.push("日期表达：用 September 10 each year，去掉 the ... of each year");
    if (/\b(a|the)\s+traditional\s+moral\b/i.test(text)) errs.push("“美德”用 virtue，不用 moral");
    return [...new Set(errs)];
  }

  function emptyScoreAnalysis(kind, text, w) {
    const hasText = !!String(text || "").trim();
    const msg = hasText ? `只有 ${w} 词，内容太少，无法评分` : (kind === "writing" ? "还没有写作文" : "还没有写译文");
    return kind === "writing"
      ? { total: 0, content: 0, structure: 0, language: 0, mechanics: 0, issues: [["bad", msg]], w, ttr: 0, avg: 0 }
      : { total: 0, content: 0, language: 0, fluency: 0, issues: [["bad", msg]], w, ttr: 0, avg: 0 };
  }

  function analyzeWriting(text) {
    const w = countWords(text);
    if (w < 15) return emptyScoreAnalysis("writing", text, w);
    const paras = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const sents = text.split(/[.!?]+/).filter((s) => s.trim()).length;
    const lower = text.toLowerCase();
    const words = lower.match(/[a-z']+/g) || [];
    const uniq = new Set(words).size;
    const ttr = words.length ? uniq / words.length : 0;
    const conn = (D.writing.connectors || []).filter((c) => lower.includes(c.toLowerCase()));
    const kws = D.writing.keyPoints || [];
    const hit = kws.filter((k) => lower.includes(String(k).toLowerCase()));
    const issues = [];

    let content = 0;
    if (w >= 120 && w <= 180) content = 2;
    else if (w >= 90) content = 1;
    if (w < 120) issues.push(["warn", `字数 ${w}，少于 120 词`]);
    else if (w > 180) issues.push(["warn", `字数 ${w}，超过 180 词`]);
    else issues.push(["ok", `字数 ${w}，在 120–180 区间`]);
    content += Math.min(2, Math.round((hit.length / Math.max(1, kws.length)) * 2));
    content = Math.min(4, content);
    issues.push([hit.length >= Math.ceil(kws.length * 0.5) ? "ok" : "warn", `题目关键词覆盖 ${hit.length}/${kws.length}${hit.length ? "：" + hit.join(" / ") : ""}`]);

    let structure = 0;
    if (paras >= 3) structure = 2;
    else if (paras === 2) structure = 1;
    if (conn.length >= 3) structure += 2;
    else if (conn.length >= 1) structure += 1;
    structure = Math.min(4, structure);
    issues.push([paras >= 3 ? "ok" : "warn", `段落 ${paras} 段，连接词 ${conn.length} 个${conn.length ? "：" + conn.join(" / ") : ""}`]);

    const avg = sents ? Math.round(w / sents) : 0;
    const grammar = commonGrammarErrors(text);
    const unknown = spellUnknown(text);
    let language = 0;
    if (ttr >= 0.4) language += 1;
    if (avg >= 12 && avg <= 28) language += 1;
    if (/\b(which|that|because|although|while|if|when)\b/i.test(text)) language += 1;
    if (!grammar.length) language += 1;
    language = Math.max(0, language - Math.min(4, grammar.length + Math.ceil(unknown.length / 2)));
    if (grammar.length) issues.push(["warn", "语法/用法：" + grammar.join("；")]);
    if (unknown.length) issues.push(["warn", "可能拼写错误：" + unknown.slice(0, 8).join(", ")]);
    if (avg > 28) issues.push(["warn", `平均句长 ${avg} 词，句子偏长`]);

    let mechanics = 0;
    if (/^[A-Z]/.test(text.trim())) mechanics += 1;
    if (/[.!?]\s*$/.test(text.trim())) mechanics += 1;
    if (paras >= 2 && !/\s{2,}/.test(text)) mechanics += 1;
    if (text && !/[.!?]\s*$/.test(text.trim())) issues.push(["warn", "结尾缺少句号"]);
    if (text && !/^[A-Z]/.test(text.trim())) issues.push(["warn", "开头没有大写"]);
    if (!text.trim()) issues.push(["bad", "还没有写内容"]);

    const total = Math.min(15, content + structure + language + mechanics);
    return { total, content, structure, language, mechanics, issues, w, ttr, avg };
  }

  function analyzeTranslation(text) {
    const w = countWords(text);
    if (w < 8) return emptyScoreAnalysis("translation", text, w);
    const sents = text.split(/[.!?]+/).filter((s) => s.trim()).length;
    const lower = text.toLowerCase();
    const words = lower.match(/[a-z']+/g) || [];
    const uniq = new Set(words).size;
    const ttr = words.length ? uniq / words.length : 0;
    const avg = sents ? Math.round(w / sents) : 0;
    const groups = D.translation.keyPoints || [];
    const hit = groups.filter((g) => g.some((k) => lower.includes(String(k).toLowerCase())));
    const issues = [];

    const content = Math.min(6, Math.round((hit.length / Math.max(1, groups.length)) * 6));
    issues.push([hit.length >= Math.ceil(groups.length * 0.6) ? "ok" : "warn", `信息点覆盖 ${hit.length}/${groups.length}`]);

    const grammar = commonGrammarErrors(text);
    const unknown = spellUnknown(text);
    let language = 5;
    language -= Math.min(5, grammar.length + Math.ceil(unknown.length / 2));
    language = Math.max(0, language);
    if (grammar.length) issues.push(["warn", "语法/用法：" + grammar.join("；")]);
    if (unknown.length) issues.push(["warn", "可能拼写错误：" + unknown.slice(0, 8).join(", ")]);
    if (sents < 4) issues.push(["warn", `只检测到 ${sents} 句，原文有 6 句，信息可能不完整`]);

    let fluency = 0;
    if (ttr >= 0.4) fluency += 1;
    if (avg >= 10 && avg <= 25) fluency += 1;
    if (/[,]|\b(which|that|because|although|while|and)\b/i.test(text)) fluency += 1;
    if (/[.!?]\s*$/.test(text.trim())) fluency += 1;
    fluency = Math.max(0, Math.min(4, fluency) - Math.min(2, Math.floor(grammar.length / 3)));
    if (avg > 28) issues.push(["warn", `平均句长 ${avg} 词，句子偏长`]);
    if (text && !/[.!?]\s*$/.test(text.trim())) issues.push(["warn", "结尾缺少句号"]);
    if (!text.trim()) issues.push(["bad", "还没有写译文"]);

    const total = Math.min(15, content + language + fluency);
    return { total, content, language, fluency, issues, w, ttr, avg };
  }

  function writingFeedback(text) {
    return scorecardHTML(analyzeWriting(text), "writing");
  }

  function translationFeedback(text) {
    return scorecardHTML(analyzeTranslation(text), "translation");
  }

  function addVocabModal() {
    const root = $("#modalRoot");
    root.innerHTML = `<div class="modal"><div class="modal-card">
      <h3>添加表达</h3><p>手动补充一个词、短语或句型。</p>
      <input id="mvEn" class="editor" style="min-height:auto;padding:9px 11px;margin-bottom:8px" placeholder="English expression">
      <input id="mvZh" class="editor" style="min-height:auto;padding:9px 11px;margin-bottom:8px" placeholder="中文意思">
      <input id="mvNote" class="editor" style="min-height:auto;padding:9px 11px;margin-bottom:14px" placeholder="备注（可选）">
      <div class="modal-actions"><button class="btn" data-cancel>取消</button><button class="btn btn-primary" data-save>保存</button></div>
    </div></div>`;
    root.querySelector("[data-cancel]").onclick = () => { root.innerHTML = ""; };
    root.querySelector("[data-save]").onclick = () => {
      const en = $("#mvEn").value.trim(), zh = $("#mvZh").value.trim(), note = $("#mvNote").value.trim();
      if (!en) { toast("请填写英文表达"); return; }
      addVocab({ en, zh, note, src: "手动" });
      root.innerHTML = "";
      render();
    };
  }

  async function runAssistant() {
    const input = $("#trInput");
    const out = $("#trResult");
    const text = input.value.trim();
    if (!text) { toast("先输入要翻译的文本"); return; }
    out.classList.remove("empty");
    out.textContent = "翻译中…";
    const r = await translateText(text);
    out.textContent = r;
    ui.trHistory.unshift({ src: text, out: r });
    ui.trHistory = ui.trHistory.slice(0, 10);
    const h = $("#trHistory"); if (h) h.innerHTML = renderHistory();
  }

  function copyText(t) {
    if (!t) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(() => toast("已复制")).catch(() => fallbackCopy(t));
    } else fallbackCopy(t);
  }
  function fallbackCopy(t) {
    const ta = document.createElement("textarea");
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("已复制"); } catch (e) { toast("复制失败"); }
    ta.remove();
  }

  /* ---------------- boot ---------------- */

  bind();
  initSelection();
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".pa-picker")) $$(".pa-picker.open").forEach((p) => p.classList.remove("open"));
  });
  syncProfile();
  applyFontScales(S.settings.fontScaleZh || S.settings.fontScale || 1, S.settings.fontScaleEn || S.settings.fontScale || 1, false);
  render();
  updateCountdowns();
  setInterval(updateCountdowns, 60000);
  setInterval(refreshGreeting, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshGreeting(); });
  if (!S.settings.introSeen) setTimeout(() => openIntro(true), 500);
  else if (!S.settings.onboarded) setTimeout(() => openSettings(true), 500);

  // mock exam global events (delegated on body)
  document.addEventListener("click", (e) => {
    const sheetCard = e.target.closest("[data-mock-sheet-card]");
    if (sheetCard && ui.mock) {
      ui.mock.sheetCard = sheetCard.dataset.mockSheetCard;
      closeMockLetterPicker();
      renderSheet();
      return;
    }
    const letterOpt = e.target.closest("[data-mock-letter-value]");
    if (letterOpt && ui.mock) {
      const n = Number(letterOpt.dataset.n);
      const l = letterOpt.dataset.mockLetterValue;
      if (Number(ui.mock.stageIndex) === 2) {
        ui.mock.answers[n] = l;
        updateMockProgress();
        const b = document.querySelector(`[data-mock-letter-open="${n}"]`);
        if (b) {
          b.classList.add("has");
          const txt = b.querySelector("span");
          if (txt) txt.textContent = l;
        }
      }
      closeMockLetterPicker();
      return;
    }
    const letterOpen = e.target.closest("[data-mock-letter-open]");
    if (letterOpen && ui.mock) {
      openMockLetterPicker(Number(letterOpen.dataset.mockLetterOpen), letterOpen);
      return;
    }
    if (!e.target.closest("#mockLetterPop") && !e.target.closest("[data-mock-letter-open]")) closeMockLetterPicker();
    const mp = e.target.closest("[data-mock-part]");
    if (mp && ui.mock) { switchMockPart(mp.dataset.mockPart); return; }
    const rt = e.target.closest("[data-mock-read-tab]");
    if (rt && ui.mock) {
      ui.mockReadingTab = rt.dataset.mockReadTab;
      const p = $("#examTextPaper");
      if (p) { p.innerHTML = mockPaperHTML(); p.scrollTop = 0; }
      return;
    }
    const mo = e.target.closest("[data-mock-opt]");
    if (mo && ui.mock) { syncMockAnswer(Number(mo.dataset.mockOpt), mo.dataset.l); return; }
    const ms = e.target.closest("[data-mock-stem]");
    if (ms && ui.mock) {
      const box = ms.closest(".mp-q");
      const stem = box ? box.querySelector(".mp-stem") : null;
      if (stem) {
        const hidden = stem.classList.toggle("off");
        ms.innerHTML = icon(hidden ? "eye" : "eye-off");
      }
      return;
    }
    const mr = e.target.closest("[data-mock-rate]");
    if (mr && ui.mock) {
      const a = $("#mockAudio");
      const rate = Number(mr.dataset.mockRate) || 1;
      ui.mock.rate = rate;
      if (a) a.playbackRate = rate;
      $$(".mp-rates button").forEach((b) => b.classList.toggle("active", Number(b.dataset.mockRate) === rate));
      return;
    }
    const ap = e.target.closest("[data-mock-audio-play]");
    if (ap && ui.mock) {
      const a = $("#mockAudio");
      if (!a) return;
      ap.disabled = true;
      a.play().then(() => { ap.innerHTML = "听力播放中…"; }).catch(() => {
        ap.disabled = false;
        toast("音频加载失败，请检查网络或本地音频文件");
      });
      return;
    }
    const q = e.target.closest("[data-mock-q]");
    if (q && ui.mock) { syncMockAnswer(Number(q.dataset.mockQ), q.dataset.l); return; }
    const f = e.target.closest("[data-mock-flag]");
    if (f && ui.mock) {
      const n = Number(f.dataset.mockFlag);
      ui.mock.marked[n] = !ui.mock.marked[n];
      f.style.color = ui.mock.marked[n] ? "#ffc46b" : "var(--muted-2)";
      return;
    }
    const nav = e.target.closest("[data-mock-nav]");
    if (nav && ui.mock) { switchMockSection(nav.dataset.mockNav); return; }
    const pg = e.target.closest("[data-mock-page]");
    if (pg && ui.mock) { setExamPage(ui.mockPage + Number(pg.dataset.mockPage)); return; }
    if (e.target.closest("[data-mock-score-view]") && ui.mock) { showMockScores(); return; }
    if (e.target.closest("[data-mock-peek-close]")) { $("#mockPeekBox")?.classList.remove("show"); return; }
    if (e.target.closest("[data-mock-pause]") && ui.mock) { setMockPaused(!ui.mock.paused); return; }
    if (e.target.closest("[data-mock-pause-leave]") && ui.mock) { leavePausedMock(); return; }
    if (e.target.closest("[data-mock-resume], [data-mock-resume-global]") && ui.mock) { setMockPaused(false); return; }
    if (e.target.closest("[data-mock-section-submit]") && ui.mock) { submitMockSection(); return; }
    if (e.target.closest("[data-mock-submit]") && ui.mock) { finishMock(false); return; }
    if (e.target.closest("[data-mock-exit]") && ui.mock) {
      confirmBox("退出模拟考试？", "本次答题不会保存，计时也会停止。", () => {
        const a = $("#mockAudio");
        if (a) a.pause();
        clearInterval(ui.mock.id);
        ui.mock = null;
        document.body.style.overflow = "";
        const sh = $("#examShell");
        if (sh) sh.remove();
        render();
      }, "退出");
      return;
    }
    if (e.target.closest("[data-mock-toggle-sheet]")) { $("#examSheet").classList.toggle("open"); return; }
  });

  document.addEventListener("input", (e) => {
    if (!ui.mock) return;
    if (e.target.id === "mockWriting" && ui.mock.stageIndex === 0) ui.mock.writing = e.target.value;
    if (e.target.id === "mockTranslation" && ui.mock.stageIndex === 2) ui.mock.translation = e.target.value;
  });

  document.addEventListener("change", (e) => {
    if (!ui.mock || ui.mock.stageIndex !== 2) return;
    if (e.target.matches("[data-mock-select]")) {
      const n = Number(e.target.dataset.mockSelect);
      const v = e.target.value;
      if (v) ui.mock.answers[n] = v; else delete ui.mock.answers[n];
      updateMockProgress();
    }
  });
})();
