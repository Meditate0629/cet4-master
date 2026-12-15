/* Data validation for CET-4 MASTER.
   Usage: node tools/validate.js */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const errors = [];
const warnings = [];

function loadGlobal(rel, key) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { errors.push(`missing file: ${rel}`); return null; }
  const ctx = { window: {} };
  vm.createContext(ctx);
  try {
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: rel });
  } catch (e) {
    errors.push(`${rel}: ${e.message}`);
    return null;
  }
  return ctx.window[key] || null;
}

function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }

function checkQuestion(q, label, expectedLetters) {
  if (!q || typeof q.n !== "number") { errors.push(`${label}: question has no numeric n`); return; }
  const tag = `${label} Q${q.n}`;
  if (!q.stem) errors.push(`${tag}: missing stem`);
  if (!isObj(q.options)) errors.push(`${tag}: missing options`);
  else {
    const letters = Object.keys(q.options);
    if (letters.length !== 4) errors.push(`${tag}: expected 4 options, got ${letters.length}`);
    if (!letters.every((l) => expectedLetters.includes(l))) errors.push(`${tag}: option letters must be ${expectedLetters.join("/")}`);
  }
  if (!q.answer) errors.push(`${tag}: missing answer`);
  else if (q.options && !q.options[q.answer]) errors.push(`${tag}: answer ${q.answer} not in options`);
}

function checkPaper(D, label) {
  if (!isObj(D)) { errors.push(`${label}: data is not an object`); return; }
  if (D.sourceOnly) {
    if (!D.meta || !D.meta.paper) errors.push(`${label}: source-only paper missing meta.paper`);
    if (!D.source || !D.source.paperPdf) errors.push(`${label}: source-only paper missing source.paperPdf`);
    if (!D.mock || !D.mock.sourceOnly) errors.push(`${label}: source-only paper missing mock.sourceOnly`);
    return;
  }
  if (D.textDraft) {
    if (!D.meta || !D.meta.paper) errors.push(`${label}: draft missing meta.paper`);
    const ls = (D.listening && D.listening.sections) || [];
    if (ls.reduce((n, s) => n + (s.questions || []).length, 0) !== 25) errors.push(`${label}: draft listening total must be 25`);
    const rs = (D.reading && D.reading.types) || [];
    if (!rs.length) errors.push(`${label}: draft reading types missing`);
    const L = D.mock && D.mock.keys && D.mock.keys.listening;
    const R = D.mock && D.mock.keys && D.mock.keys.reading;
    if (!Array.isArray(L) || L.length !== 25) errors.push(`${label}: draft mock listening keys must have 25 slots`);
    if (!Array.isArray(R) || R.length !== 30) errors.push(`${label}: draft mock reading keys must have 30 slots`);
    return;
  }
  ["meta", "writing", "translation", "listening", "reading", "mock"].forEach((k) => {
    if (!D[k]) errors.push(`${label}: missing section "${k}"`);
  });
  if (D.writing) {
    if (!D.writing.promptEn) errors.push(`${label}: writing.promptEn missing`);
    if (!Array.isArray(D.writing.model) || D.writing.model.length < 2) errors.push(`${label}: writing.model should have paragraphs`);
  }
  if (D.translation && !D.translation.promptZh) errors.push(`${label}: translation.promptZh missing`);

  if (D.listening && Array.isArray(D.listening.sections)) {
    const expected = { A: 7, B: 8, C: 10 };
    D.listening.sections.forEach((sec) => {
      const qs = sec.questions || [];
      if (expected[sec.id] && qs.length !== expected[sec.id]) errors.push(`${label}: listening ${sec.id} expected ${expected[sec.id]} questions, got ${qs.length}`);
      qs.forEach((q) => checkQuestion(q, `${label} listening ${sec.id}`, ["A", "B", "C", "D"]));
    });
    const total = D.listening.sections.reduce((n, s) => n + (s.questions || []).length, 0);
    if (total !== 25) errors.push(`${label}: listening total ${total} (expected 25)`);
  }

  if (D.reading && Array.isArray(D.reading.types)) {
    const byId = Object.fromEntries(D.reading.types.map((t) => [t.id, t]));
    ["careful", "banked", "matching", "careful2"].forEach((id) => {
      if (!byId[id]) errors.push(`${label}: reading type "${id}" missing`);
    });
    const careful = byId.careful;
    if (careful) {
      (careful.questions || []).forEach((q) => checkQuestion(q, `${label} reading careful`, ["A", "B", "C", "D"]));
      if ((careful.questions || []).length !== 5) errors.push(`${label}: careful should have 5 questions`);
    }
    const careful2 = byId.careful2;
    if (careful2) {
      (careful2.questions || []).forEach((q) => checkQuestion(q, `${label} reading careful2`, ["A", "B", "C", "D"]));
      if ((careful2.questions || []).length !== 5) errors.push(`${label}: careful2 should have 5 questions`);
    }
    const banked = byId.banked;
    if (banked) {
      if (!Array.isArray(banked.passage) || !banked.passage.length) errors.push(`${label}: banked.passage missing`);
      if (!Array.isArray(banked.bank) || banked.bank.length !== 15) errors.push(`${label}: banked.bank should have 15 words`);
      if ((banked.questions || []).length !== 10) errors.push(`${label}: banked should have 10 questions`);
    }
    const matching = byId.matching;
    if (matching) {
      if (!Array.isArray(matching.passage) || matching.passage.length < 7) errors.push(`${label}: matching.passage missing`);
      if (!Array.isArray(matching.letters) || matching.letters.length < 7) errors.push(`${label}: matching.letters missing`);
      if ((matching.questions || []).length !== 10) errors.push(`${label}: matching should have 10 questions`);
    }
    const total = D.reading.types.reduce((n, t) => n + (t.questions || []).length, 0);
    if (total !== 30) errors.push(`${label}: reading total ${total} (expected 30)`);
  }

  if (D.mock) {
    const L = D.mock.keys && D.mock.keys.listening;
    const R = D.mock.keys && D.mock.keys.reading;
    if (!Array.isArray(L) || L.length !== 25) errors.push(`${label}: mock.keys.listening must have 25`);
    if (!Array.isArray(R) || R.length !== 30) errors.push(`${label}: mock.keys.reading must have 30`);
    if (Array.isArray(L) && L.some((x) => !/^[A-D]$/.test(x))) errors.push(`${label}: listening keys must be A-D`);
    if (Array.isArray(R) && R.some((x) => !/^[A-P]$/.test(x))) errors.push(`${label}: reading keys must be A-P`);
  }
}

const D = loadGlobal("js/data.js", "CET4_DATA");
if (D) checkPaper(D, "2026-06-1");

const LIB = loadGlobal("js/library.js", "CET4_LIBRARY");
if (LIB) {
  if (!Array.isArray(LIB) || !LIB.length) errors.push("library: empty or invalid");
  else {
    let sets = 0;
    LIB.forEach((session) => {
      (session.sets || []).forEach((s) => {
        if (s.set >= 1 && s.paper) sets++;
        if (s.paper && !s.paper.endsWith(".pdf")) warnings.push(`library ${session.label} set ${s.set}: paper is not a PDF`);
      });
    });
    console.log(`library: ${LIB.length} sessions, ${sets} sets with paper`);
  }
}

const EXTRA = loadGlobal("js/listening-sets.js", "CET4_EXTRA_LISTENING");
if (EXTRA) {
  EXTRA.forEach((set) => {
    if (!Array.isArray(set.keys) || set.keys.length !== 25) errors.push(`extra listening ${set.id}: keys must have 25`);
    if (!Array.isArray(set.questions) || set.questions.length !== 25) errors.push(`extra listening ${set.id}: questions must have 25`);
    if (set.audio && !fs.existsSync(path.join(ROOT, set.audio))) errors.push(`extra listening ${set.id}: audio missing ${set.audio}`);
    (set.pages || []).forEach((n) => {
      const img = `${set.imgDir || ""}page-${String(n).padStart(2, "0")}.webp`;
      if (!fs.existsSync(path.join(ROOT, img))) errors.push(`extra listening ${set.id}: image missing ${img}`);
    });
  });
  console.log(`extra listening sets: ${EXTRA.length}`);
}

const TEXT = loadGlobal("js/papers.js", "CET4_TEXT_PAPERS");
if (TEXT) {
  TEXT.forEach((p) => {
    if (!p.id || !p.title) errors.push("papers.js: every entry needs id and title");
    if (!p.file) return;
    if (!fs.existsSync(path.join(ROOT, p.file))) { errors.push(`papers.js: file missing for ${p.id}: ${p.file}`); return; }
    const data = loadGlobal(p.file, "CET4_PAPER_DATA");
    if (data) checkPaper(data, p.id);
  });
  console.log(`text papers: ${TEXT.length}`);
  if (TEXT.length !== 50) errors.push(`papers.js: expected 50 imported AB papers, got ${TEXT.length}`);
}

warnings.forEach((w) => console.warn("WARN ", w));
if (errors.length) {
  errors.forEach((e) => console.error("ERROR", e));
  console.error(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(1);
}
console.log(`\nOK — 0 errors, ${warnings.length} warning(s)`);
