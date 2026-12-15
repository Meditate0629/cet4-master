# 套卷数据格式

每套已数字化的试卷一个文件，按需加载。默认套卷 `2026-06-1` 在 `js/data.js` 里同步加载；其余套卷放在本目录，文件名建议 `<year>-<month>-<set>.js`。

## 文件模板

```js
window.CET4_PAPER_DATA = {
  meta: {
    examDate: "2026-12-12T09:00:00+08:00",
    target: 500,
    paper: "2025年12月大学英语四级真题（第1套）",
    audio: "assets/2025-12-1.mp3",
    paperPdf: "../01.2016-2026.06【新题型，按年份分类】/.../真题.pdf",
    analysisPdf: "../.../解析.pdf"
  },
  writing: {
    id: "w-2025-12-1",
    title: "...",
    titleZh: "...",
    promptEn: "...",
    promptZh: "...",
    minutes: 30,
    analysis: "...",
    model: ["第一段", "第二段", "第三段"],
    translation: ["第一段译文", "..."],
    vocab: [{ en: "reshape", zh: "重塑", note: "v." }],
    patterns: [{ en: "...", zh: "..." }],
    connectors: ["To begin with"],
    tips: ["..."]
  },
  translation: {
    id: "t-2025-12-1",
    title: "...",
    titleZh: "...",
    promptZh: "...",
    minutes: 30,
    reference: "...",
    simple: "...",
    vocab: [],
    collocations: [],
    structures: [],
    alternatives: []
  },
  listening: {
    id: "l-2025-12-1",
    title: "2025年12月 听力 · Section A/B/C",
    note: "...",
    sections: [
      {
        id: "A", title: "Section A · News Reports", subtitle: "...",
        available: true,
        questions: [
          { n: 1, stem: "...", options: { A: "...", B: "...", C: "...", D: "..." }, answer: "A", explain: "...", key: "..." }
        ],
        transcript: [{ title: "...", zhTitle: "...", text: "...", zh: "..." }]
      }
    ]
  },
  reading: {
    id: "r-2025-12-1",
    title: "...",
    note: "...",
    types: [
      {
        id: "careful", title: "仔细阅读", subtitle: "...", available: true,
        passageTitle: "...", paragraphs: ["..."],
        questions: [{ n: 46, stem: "...", options: { A: "...", B: "...", C: "...", D: "..." }, answer: "D", explain: "...", key: "..." }]
      },
      {
        id: "banked", title: "选词填空", subtitle: "...", available: true, mode: "text",
        passageTitle: "...", passage: ["... __26__ ..."],
        bank: [{ l: "A", w: "available" }],
        questions: [{ n: 26, answer: "N", explain: "..." }]
      },
      {
        id: "matching", title: "长篇匹配", subtitle: "...", available: true, mode: "text",
        passageTitle: "...", letters: "ABCDEFGHIJKL".split(""),
        passage: ["A) ...", "B) ..."],
        questions: [{ n: 36, stem: "...", answer: "C", explain: "..." }]
      },
      {
        id: "careful2", title: "仔细阅读 · Passage Two", subtitle: "...", available: true,
        passageTitle: "...", paragraphs: ["..."],
        questions: [{ n: 51, stem: "...", options: { A: "...", B: "...", C: "...", D: "..." }, answer: "A", explain: "..." }]
      }
    ]
  },
  mock: {
    title: "2025年12月四级真题 · 第1套",
    minutes: 125,
    sections: [
      { id: "writing", name: "Writing", zh: "写作", minutes: 30, score: 106.5 },
      { id: "listening", name: "Listening", zh: "听力", minutes: 25, score: 248.5 },
      { id: "reading", name: "Reading", zh: "阅读", minutes: 40, score: 248.5 },
      { id: "translation", name: "Translation", zh: "翻译", minutes: 30, score: 106.5 }
    ],
    keys: {
      listening: ["A", "... 25 个"],
      reading: ["A", "... 30 个"]
    }
  },
  glossary: { "word": "释义" }
};
```

## 注册套卷

在 `js/papers.js` 里加一条：

```js
{
  id: "2025-12-1",
  title: "2025年12月 · 第1套",
  year: 2025,
  month: 12,
  set: 1,
  file: "papers/2025-12-1.js",
  loaded: false
}
```

页面会按需注入这个脚本，只有打开该套时才加载，不影响启动速度。

## 必须满足

- 听力 25 题（7 + 8 + 10），每题 4 个选项，答案 A–D。
- 阅读 30 题：
  - 选词填空 26–35，词库 A–O；
  - 长篇匹配 36–45，段落 A–L；
  - 仔细阅读 46–55，每题 A–D。
- `mock.keys.listening` 25 项，`mock.keys.reading` 30 项。
- 所有题目必须来自原卷；缺答案就标注，不要编造。

## 校验

```bash
npm run validate
```

会检查题量、选项、答案长度和题库索引；有错误会以非零状态退出。

## 从 PDF 导入的建议流程

1. 优先用带文字层的真题 PDF 提取题目和选项。
2. 解析 PDF 若为扫描件，需要 OCR，再逐题校对答案。
3. 先填听力和阅读的客观题与答案，再补写作/翻译的范文和表达。
4. 每套录完跑一次 `npm run validate`，再在页面里实际做一遍。
