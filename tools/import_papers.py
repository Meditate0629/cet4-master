import json, os, re, fitz, pathlib, html

ROOT = pathlib.Path(__file__).resolve().parents[2]
PROJECT = ROOT / 'CET4-MASTER'
LIB = json.loads((ROOT / 'library-export.json').read_text(encoding='utf-8'))
OUT = PROJECT / 'papers'
OUT.mkdir(exist_ok=True)

# Existing verified answer keys for the extra listening sets are kept in listening-sets.js.
# OCR answer snippets are intentionally treated as partial and never used to claim full automatic marking.

def clean_text(s):
    s = s.replace('\u0000','').replace('\r','')
    return re.sub(r'\n{3,}', '\n\n', s).strip()

def extract_prompt(txt, start, ends):
    m = re.search(start, txt, re.I)
    if not m: return ''
    tail = txt[m.end():]
    endpos = [tail.lower().find(e.lower()) for e in ends]
    endpos = [x for x in endpos if x >= 0]
    out = tail[:min(endpos) if endpos else 1600]
    out = re.sub(r'\s+', ' ', out).strip()
    # Remove footer/page noise while keeping the exam instruction.
    out = re.split(r'\b(?:Part\s*(?:n|II|III|IV)|Section\s+[ABC])\b', out, maxsplit=1, flags=re.I)[0]
    return out[:2400]

def parse_options(doc):
    # Use block coordinates so two-column A/C, B/D layouts are associated correctly.
    records = []
    for pi, page in enumerate(doc):
        starts = []
        lines = []
        for b in page.get_text('blocks'):
            x0,y0,x1,y1,t,*_ = b
            raw_lines = t.replace('\r','').split('\n')
            step = (y1-y0)/max(1,len(raw_lines))
            for i,line in enumerate(raw_lines):
                line=line.strip()
                if not line: continue
                y=y0+i*step
                m=re.match(r'^(\d{1,2})\.\s*(.*)$', line)
                if m and 1 <= int(m.group(1)) <= 55:
                    starts.append((int(m.group(1)), y, x0, pi))
                lines.append((x0,y,line,pi))
        for qn,y,x,pg in starts:
            records.append({'n':qn,'page':pg+1,'y':round(y,1),'x':round(x,1),'options':{}})
        # process option lines against nearest question row on the same page
        for x,y,line,pg in lines:
            tokens=list(re.finditer(r'\b([A-D])\)\s*', line))
            if not tokens: continue
            for i,tok in enumerate(tokens):
                letter=tok.group(1)
                val=line[tok.end():(tokens[i+1].start() if i+1<len(tokens) else len(line))].strip(' .')
                if not val: continue
                candidates=[r for r in records if r['page']==pg+1 and r['y']<=y+1]
                if not candidates: continue
                if x >= 180:
                    # Right column options share the y row with the left-column question.
                    near=min(candidates,key=lambda r: abs(r['y']-y))
                    if abs(near['y']-y)>26: continue
                else:
                    near=max(candidates,key=lambda r:r['y'])
                near['options'][letter]=val
    out=[]
    for r in sorted(records,key=lambda x:(x['n'],x['page'],x['y'])):
        if r['n'] not in [q['n'] for q in out]:
            out.append(r)
        else:
            prev=next(q for q in out if q['n']==r['n'])
            prev['options'].update(r['options'])
            prev['page']=min(prev['page'],r['page'])
    return out

def find_source_text(paper_path):
    try:
        doc=fitz.open(str(paper_path))
        txt=clean_text('\n'.join(p.get_text() for p in doc))
        return doc,txt,True
    except Exception:
        return None,'',False

def safe_title(year, month, setn):
    return f'{year}年{month}月 · 第{setn}套'

def paper_file_path(rel):
    return (PROJECT / rel).resolve()

manifest=[]
for session in LIB:
    for item in session.get('sets',[]):
        setn=item.get('set',0)
        if setn<1 or not item.get('paper'): continue
        pid=f"{session['year']}-{session['month']:02d}-{setn}"
        if pid=='2026-06-1':
            manifest.append({'id':pid,'title':safe_title(session['year'],session['month'],setn),'status':'complete','file':None,'year':session['year'],'month':session['month'],'set':setn})
            continue
        pf=paper_file_path(item['paper'])
        doc,txt,text_ok=find_source_text(pf)
        questions=parse_options(doc) if doc else []
        # Keep a public, local text snapshot for searchable practice. PDFs remain source links only.
        snapshot=txt[:70000]
        writing=extract_prompt(txt,r'Part\s*I\s+Writing', ['Listening','Part III','Part IV']) if txt else ''
        translation=extract_prompt(txt,r'Part\s*IV\s+Translation', ['Answer Sheet','Part V']) if txt else ''
        # If the PDF has no text layer, leave the prompt explicit instead of inventing it.
        if not writing: writing='原卷写作题目请打开试卷查看。'
        if not translation: translation='原卷翻译题目请打开试卷查看。'
        listening_q=[q for q in questions if q['n']<=25]
        reading_q=[q for q in questions if q['n']>=26]
        def jq(q, fallback):
            opts=q.get('options') or {}
            return {'n':q['n'],'stem':fallback,'options':opts,'answer':None,'sourcePage':q.get('page')}
        lqs=[jq(q,'听力题干请播放音频。') for q in listening_q]
        # Fill missing listening numbers with an explicit source marker, never dummy options.
        for n in range(1,26):
            if not any(q['n']==n for q in lqs): lqs.append({'n':n,'stem':'听力第%d题，题干与选项请查看原卷。'%n,'options':{},'answer':None})
        lqs=sorted(lqs,key=lambda q:q['n'])[:25]
        rqs=[jq(q,'阅读原卷第%d题。'%q['n']) for q in reading_q]
        for n in range(26,56):
            if not any(q['n']==n for q in rqs): rqs.append({'n':n,'stem':'阅读原卷第%d题，题干与选项请查看原卷。'%n,'options':{},'answer':None})
        rqs=sorted(rqs,key=lambda q:q['n'])[:30]
        sections=[{'id':'A','title':'Section A · News Reports','available':True,'mode':'source','questions':lqs[:7]}, {'id':'B','title':'Section B · Conversations','available':True,'mode':'source','questions':lqs[7:15]}, {'id':'C','title':'Section C · Passages','available':True,'mode':'source','questions':lqs[15:25]}]
        rtypes=[
          {'id':'banked','title':'选词填空','subtitle':'原卷 Section A','available':True,'mode':'source','questions':rqs[:10]},
          {'id':'matching','title':'长篇匹配','subtitle':'原卷 Section B','available':True,'mode':'source','questions':rqs[10:20]},
          {'id':'careful','title':'仔细阅读一','subtitle':'原卷 Section C','available':True,'mode':'source','questions':rqs[20:25]},
          {'id':'careful2','title':'仔细阅读二','subtitle':'原卷 Section C','available':True,'mode':'source','questions':rqs[25:30]}
        ]
        # Audio list is already encoded in the library entry.
        audio=(item.get('audio') or [None])[0]
        data={
          'sourceOnly':True,
          'meta':{'examDate':f"{session['year']}-{session['month']:02d}-01T09:00:00+08:00",'target':500,'paper':f"{session['label']}大学英语四级真题（第{setn}套）",'audio':audio,'paperPdf':item.get('paper'),'analysisPdf':item.get('analysis')},
          'writing':{'id':f'w-{pid}','title':f'{session["label"]}写作','titleZh':'原卷写作','promptEn':writing,'promptZh':'原卷写作题目请打开试卷查看。','minutes':30,'model':[],'translation':[],'vocab':[],'patterns':[],'connectors':[],'tips':[]},
          'translation':{'id':f't-{pid}','title':f'{session["label"]}翻译','titleZh':'原卷翻译','promptZh':translation,'minutes':30,'reference':'参考译文请打开解析文件查看。','simple':'','vocab':[],'collocations':[],'structures':[],'alternatives':[]},
          'listening':{'id':f'l-{pid}','title':f'{session["label"]}听力','note':'原卷听力已导入，题干与答案以原卷/解析为准。','sections':sections},
          'reading':{'id':f'r-{pid}','title':f'{session["label"]}阅读','note':'阅读原文与解析已导入档案，请打开原卷查看完整文章。','types':rtypes},
          'mock':{'title':f'{session["label"]}四级真题 · 第{setn}套','minutes':125,'sourceOnly':True,'sections':[{'id':'writing','name':'Writing','zh':'写作','minutes':30,'score':106.5},{'id':'listening','name':'Listening','zh':'听力','minutes':25,'score':248.5},{'id':'reading','name':'Reading','zh':'阅读','minutes':40,'score':248.5},{'id':'translation','name':'Translation','zh':'翻译','minutes':30,'score':106.5}], 'keys':{'listening':[None]*25,'reading':[None]*30}},
          'source':{'paperPdf':item.get('paper'),'analysisPdf':item.get('analysis'),'audio':item.get('audio') or [],'pageCount':len(doc) if doc else 0,'textAvailable':text_ok and len(txt)>1000,'questionCount':len(questions),'extractedText':snapshot}
        }
        out=OUT/f'{pid}.js'
        out.write_text('/* Imported from the user-provided original paper. Unconfirmed answers stay null. */\nwindow.CET4_PAPER_DATA = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
        status='imported-text' if text_ok and len(txt)>1000 else 'imported-source'
        manifest.append({'id':pid,'title':safe_title(session['year'],session['month'],setn),'status':status,'file':f'papers/{pid}.js','year':session['year'],'month':session['month'],'set':setn,'questionCount':len(questions),'textAvailable':bool(text_ok and len(txt)>1000)})

(PROJECT/'js'/'paper-manifest.js').write_text('/* Generated import manifest for all 69 source papers. */\nwindow.CET4_PAPER_MANIFEST = '+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
# Extend papers.js from the manifest at runtime while keeping the default object in data.js.
papers_entries=[m for m in manifest if m['id']!='2026-06-1']
(PROJECT/'js'/'papers.js').write_text('''/* Imported paper registry. The default paper stays in js/data.js. */\nwindow.CET4_TEXT_PAPERS = '''+json.dumps([{'id':'2026-06-1','title':'2026年6月 · 第1套','year':2026,'month':6,'set':1,'file':None,'loaded':True}]+papers_entries,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
print('generated',len(manifest),'paper records')
print('source text available',sum(1 for m in manifest if m.get('textAvailable')))




