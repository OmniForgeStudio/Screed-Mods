const presets = [
  ['original', 'Original (platform default)'], ['jiggly', 'Jiggly'], ['smooth', 'Smooth'],
  ['over', 'Over Animated'], ['plus', 'Over Animated+'], ['studio', 'True WebStudio']
];
const root = document.documentElement;
const rail = document.querySelector('.activity-bar');
const buttons = () => [...rail.querySelectorAll('button')].filter(b => b.id !== 'actSettingsBtn' && !b.hidden && getComputedStyle(b).display !== 'none');
let mode, center, listeners, observer, wheelTime = 0;
const marked = new Set();
function layout() {
  const items = buttons();
  if (!items.includes(center)) center = items.find(b => b.classList.contains('active')) || items[0];
  const n = items.length, pivot = items.indexOf(center);
  items.forEach((b, i) => {
    const distance = (i - pivot + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
    b.style.setProperty('--wheel-angle', Math.max(-2, Math.min(2, distance)) * 45 + 'deg');
    b.dataset.wheelFace = Math.abs(distance) <= 1 ? 'visible' : 'hidden';
    marked.add(b);
  });
}
function step(direction, focus) {
  const items = buttons();
  center = items[(items.indexOf(center) + direction + items.length) % items.length];
  layout();
  if (focus) center?.focus();
}
function animateTabs(signal) {
  const bar = document.querySelector('#editorTabsBar');
  if (!bar) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'wsm-tab-pixels';
  canvas.setAttribute('aria-hidden', 'true');
  bar.parentNode.append(canvas);
  const ctx = canvas.getContext('2d');
  const cell = 4;
  let previous, frame;
  function stop() {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    if (bar.classList.contains('wsm-travelling')) bar.classList.remove('wsm-travelling');
  }
  function update() {
    const tabs = [...bar.querySelectorAll('.editor-tab')];
    const tab = tabs.find(t => t.classList.contains('active'));
    if (!tab) { previous = null; stop(); return; }
    const key = tab.dataset.path || tab.textContent;
    if (previous?.key === key) return;
    const origin = previous && tabs.find(t => (t.dataset.path || t.textContent) === previous.key);
    previous = {key};
    stop();
    if (!origin || root.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const hops = Math.abs(tabs.indexOf(tab) - tabs.indexOf(origin));
    const duration = 175 + 145 / Math.sqrt(hops);
    const start = performance.now();
    const activeStyle = getComputedStyle(tab);
    const light = root.dataset.theme === 'light';
    const fill = ({ dark: '#ec853d' })[root.dataset.theme] || activeStyle.backgroundColor;
    const accent = activeStyle.borderTopColor;
    canvas.hidden = false;
    bar.classList.add('wsm-travelling');
    function paint(now) {
      if (!tab.isConnected || !origin.isConnected) { stop(); return; }
      const t = Math.min(1, (now-start)/duration);
      const bounds = bar.getBoundingClientRect();
      const scale = bounds.width / bar.offsetWidth || 1;
      canvas.style.left = bar.offsetLeft + 'px';
      canvas.style.top = bar.offsetTop + 'px';
      canvas.width = bar.clientWidth;
      canvas.height = 8 * cell;
      const a = origin.getBoundingClientRect(), b = tab.getBoundingClientRect();
      const x0 = (a.left-bounds.left)/scale, dx = (b.left-a.left)/scale;
      const cols = Math.max(origin.offsetWidth,tab.offsetWidth)/cell;

      const crest = Math.sin(Math.PI*t);
      for (let row=0; row<8; row++) {
        for (let col=0; col<cols; col++) {
          const seed = ((row*37+col*17+row*col*3)%31)/30;
          // A shallow diagonal wave carries the copper edge across the cream tab strip.
          const leading = dx > 0 ? 1 - col / cols : col / cols;
          const delay = light ? .16 * leading + .11 * row / 7 + .025 * seed : seed * .24;
          const phase = Math.max(0,Math.min(1,(t-delay)/(light ? .705 : .76)));
          const ease = phase*phase*(3-2*phase);
          const width = origin.offsetWidth + (tab.offsetWidth-origin.offsetWidth)*ease;
          if (col*cell >= width) continue;
          const x = Math.round((x0+dx*ease)/cell)*cell+col*cell;
          ctx.fillStyle = fill;
          ctx.globalAlpha = 0.16 + 0.46 * Math.sin(Math.PI * phase) * seed;
          if (light || root.dataset.theme === 'dark') {
            const depth = 1 - row / 7;
            if (light) ctx.fillStyle = row < 2 ? '#b9673e' : '#e5ad79';
            ctx.globalAlpha = crest * (.08 + .46 * depth * depth);
          }
          ctx.fillRect(x,row*cell,cell,cell);
          if (row === 0) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = accent;
            ctx.fillRect(x,0,cell,1);
          }
        }
      }
      if (t<1) frame=requestAnimationFrame(paint); else stop();
    }
    paint(start);
  }
  const changes = new MutationObserver(update);
  changes.observe(bar,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  update();
  signal.addEventListener('abort',()=>{ changes.disconnect(); stop(); canvas.remove(); });
}
const motionAllowed = () => mode === 'studio' && !root.classList.contains('reduce-motion') && !matchMedia('(prefers-reduced-motion:reduce)').matches;
function badge(host, text, cls) {
  const b=document.createElement('span');
  b.className='wsm-feedback '+cls; b.textContent=text; b.ariaHidden='true';
  host.append(b); b.addEventListener('animationend',()=>b.remove(),{once:true});
  setTimeout(()=>b.remove(),900);
}
ws.on('save', path=>{
  if (!motionAllowed()) return;
  const tab=[...document.querySelectorAll('.editor-tab')].find(t=>t.dataset.path===path);
  if(tab) badge(tab,'✓','wsm-saved');
});

function actionMotion(signal) {
  const guest=document.querySelector('#liveFrame');
  const editor=()=>ws.editor;
  const animate=(el,frames,time=350)=>el?.animate(frames,{duration:time,easing:'cubic-bezier(.2,.8,.25,1)'});
  // These editor actions have no public mod event. Preserve their return values and restore on disable.
  function after(name, effect, before) {
    const original=window[name];
    if(typeof original!=='function') return;
    async function wrapped(...args) {
      let context;
      if(motionAllowed() && before) { try {context=await before(...args);} catch {} }
      const result=await original.apply(this,args);
      if(!signal.aborted && motionAllowed()) Promise.resolve().then(()=>effect(args,result,context)).catch(()=>{});
      return result;
    }
    window[name]=wrapped;
    signal.addEventListener('abort',()=>{if(window[name]===wrapped) window[name]=original;});
  }
  const treeRow=p=>[...document.querySelectorAll('.tree-item')].find(el=>sameFile(el.dataset.path,p));
  after('dropIntoFolder',([paths,dir,move],_,old)=>{
    if(!move || !old)return;
    const folder=treeRow(dir),dest=folder?.querySelector('.tree-icon')?.getBoundingClientRect();
    let moved=false;
    for(const path of paths){
      const row=treeRow(dir+'/'+path.split(/[\\/]/).pop()),source=old.get(path);
      if(!row || treeRow(path) || !source)continue;
      moved=true;
      if(dest && source.icon){
        const ghost=source.icon.cloneNode(true);
        Object.assign(ghost.style,{position:'fixed',pointerEvents:'none',zIndex:9999,left:source.x+'px',top:source.y+'px'});
        document.body.append(ghost);
        animate(ghost,[{transform:'none'},{transform:'translate('+ (dest.x-source.x)+'px,'+(dest.y-source.y)+'px) scale(.35)',opacity:0}],320).finished.finally(()=>ghost.remove());
      }
      animate(row,[{background:'var(--accent-dim)'},{background:'transparent'}],600);
    }
    if(!moved)return;
    animate(folder?.querySelector('.tree-icon'),[{rotate:'0deg'},{rotate:'-18deg',offset:.5},{rotate:'0deg'}]);
    for(const [path,prev] of old){
      const el=treeRow(path);
      if(el){const dy=prev.y-el.getBoundingClientRect().y;if(dy && Math.abs(dy)<80)animate(el,[{translate:'0 '+dy+'px'},{translate:'0 0'}]);}
    }
  },()=>new Map([...document.querySelectorAll('.tree-item')].map(el=>{
    const icon=el.querySelector('i'),r=(icon||el).getBoundingClientRect();
    return [el.dataset.path,{x:r.x,y:el.getBoundingClientRect().y,icon}];
  })));
  after('openInSplit',()=>{
    const pane=document.querySelector('#editorSplit:not(.hidden)');
    animate(pane,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0)'}],290);
    animate(pane?.firstElementChild,[{scale:'1 0'},{scale:'1 1'}],250);
  });  function brackets(rect,backwards=false) {
    if (!rect || !motionAllowed() || signal.aborted) return;
    const box=document.createElement('div');
    box.className='wsm-brackets';
    Object.assign(box.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'});
    document.body.append(box);
    const frames=[{opacity:0,scale:'1.07'},{opacity:1,scale:'1',offset:.35},{opacity:0,scale:'.98'}];
    if(backwards){frames.reverse();frames[1].offset=.65;}
    animate(box,frames,540).finished.finally(()=>box.remove()).catch(()=>{});
  }
  async function selectedBox(){
    if(!guest)return;
    const info=await guest.executeJavaScript("(()=>{const e=document.querySelector('.__ws-sel');if(!e)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height,innerWidth,innerHeight,getComputedStyle(e).backgroundColor]})()");
    if(!info)return;
    const [x,y,w,h,vw,vh,color]=info,r=guest.getBoundingClientRect();
    return {x:r.x+x*r.width/vw,y:r.y+y*r.height/vh,width:w*r.width/vw,height:h*r.height/vh,color};
  }
  after('veUndoRedo',([kind],_,ctx)=>{
    if(!ctx?.step || ctx.to.at(-1)!==ctx.step)return;
    brackets(ctx.box,kind==='redo');
    for(const entry of ctx.step){
      const colors=text=>[...text.matchAll(/(?:^|["';{\s])(background-color|color|border-color)\s*:\s*(#[\da-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)\s*(?=[;"'}])/gi)].map(m=>m[2]);
      const before=colors(entry.before),after=colors(entry.after);
      const i=after.findIndex((c,i)=>before[i] && c!==before[i]);
      if(i<0)continue;
      const swatch=document.createElement('span'), anchor=document.querySelector('#deviceFrame');
      swatch.className='wsm-color-rewind';swatch.ariaHidden='true';anchor.append(swatch);
      const pair=kind==='undo'?[after[i],before[i]]:[before[i],after[i]];
      animate(swatch,[{background:pair[0],transform:'rotateY(0)'},{background:pair[1],transform:'rotateY(180deg)'}],520).finished.finally(()=>swatch.remove());
      break;
    }
  },async kind=>{
    const to=kind==='undo'?veHist.redo:veHist.undo, from=kind==='undo'?veHist.undo:veHist.redo;
    return {step:from.at(-1),to,box:await selectedBox()};
  });
  after('openVisualRule',([msg],_,box)=>{
    const ed=editor(),p=ed?.getPosition(),model=ed?.getModel();
    if(!p || !model)return;
    const line=model.getLineContent(p.lineNumber), index=msg.prop?line.indexOf(msg.prop):-1;
    if(index<0)return;
    brackets(box);
    const end=line.indexOf(';',index);
    const decoration=ed.createDecorationsCollection([{range:new monaco.Range(p.lineNumber,index+1,p.lineNumber,(end<0?line.length:end)+1),options:{inlineClassName:'wsm-source-trace'}}]);
    setTimeout(()=>decoration.clear(),750);
  },selectedBox);
  // Mark the actual chosen section inside the script-free Reaver review.
  after('chooseReaverSections',()=>{
    const frame=[...document.querySelectorAll('.rr-work iframe')].at(-1);
    if(!frame)return;
    function installStitch(){
      const doc=frame.contentDocument;
      if(!doc?.head || doc.querySelector('#wsm-stitch'))return;
      const style=doc.createElement('style');
      style.id='wsm-stitch';
      style.textContent=`
        @media(prefers-reduced-motion:no-preference){
          [data-ws-keep]{position:relative}
          [data-ws-keep]::after{content:"";position:absolute;inset:0;pointer-events:none;
            background:linear-gradient(#24b58c,#24b58c) left top,linear-gradient(#24b58c,#24b58c) right top,
            linear-gradient(#24b58c,#24b58c) right bottom,linear-gradient(#24b58c,#24b58c) left bottom;
            background-repeat:no-repeat;animation:wsm-stitch 440ms ease-out both}
          @keyframes wsm-stitch{from{background-size:0 3px,3px 0,0 3px,3px 0}
            80%,to{background-size:100% 3px,3px 100%,100% 3px,3px 100%}to{opacity:0}}}`;
      doc.head.append(style);
      signal.addEventListener('abort',()=>style.remove(),{once:true});
    }
    installStitch();frame.addEventListener('load',installStitch,{signal});
  });
  if(!guest)return;
  let ticks=[],last=0,generation=0;
  async function readTicks(){
    const id=++generation;
    ticks=[];last=0;
    try {
      const values=await guest.executeJavaScript(`(()=>{
        const values=new Set();
        function collect(rules){for(const rule of rules){if(rule.media)for(const m of rule.media.mediaText.matchAll(/(?:min|max)-width\\s*:\\s*([\\d.]+)(px|em|rem)/gi))values.add(Number(m[1])*(m[2]==='px'?1:16));if(rule.cssRules)collect(rule.cssRules)}}
        for(const sheet of document.styleSheets)try{collect(sheet.cssRules)}catch{}
        return {values:[...values],width:innerWidth}
      })()`);
      if(id===generation){ticks=values.values;last=values.width;}
    }catch{}
  }
  guest.addEventListener('dom-ready',readTicks,{signal});readTicks();
  let serial=0;
  const resize=new ResizeObserver(async()=>{
    const n=++serial;
    if(!ticks.length||!motionAllowed())return;
    const width=await guest.executeJavaScript('innerWidth').catch(()=>0);
    if(!width||n!==serial||signal.aborted)return;
    const crossed=ticks.filter(v=>Math.min(last,width)<v&&v<=Math.max(last,width));
    last=width;
    if(crossed.length)badge(document.querySelector('#deviceFrame'),crossed.sort((a,b)=>Math.abs(a-width)-Math.abs(b-width))[0]+'px','wsm-tick');
  });
  resize.observe(guest); signal.addEventListener('abort',()=>resize.disconnect());
}
function activate(next) {
  listeners?.abort();
  observer?.disconnect();
  for (const b of marked) { delete b.dataset.wheelFace; b.style.removeProperty('--wheel-angle'); }
  marked.clear();
  mode = presets.some(([id]) => id === next) ? next : 'original';
  if (mode === 'original') delete root.dataset.wsmMotion;
  else root.dataset.wsmMotion = mode;
  if (mode !== 'studio') return;
  center = null;
  layout();
  listeners = new AbortController();
  const options = { signal: listeners.signal };
  rail.addEventListener('wheel', e => {
    if (!e.deltaY || e.ctrlKey) return;
    e.preventDefault();
    if (performance.now() - wheelTime < 135) return;
    wheelTime = performance.now();
    step(-Math.sign(e.deltaY), false);
  }, { ...options, passive: false });
  rail.addEventListener('keydown', e => {
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault(); step(e.key === 'ArrowUp' ? -1 : 1, true);
  }, options);
  rail.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.id !== 'actSettingsBtn') { center = b; layout(); }
  }, options);
  observer = new MutationObserver(layout);
  observer.observe(rail, { childList: true, subtree: true });
  function syncSegments() {
    document.querySelectorAll('.seg-control:not(.reaver-mode)').forEach(group => {
      const active = group.querySelector('button.active');
      if (!active || !active.offsetWidth) return;
      group.style.setProperty('--segment-left', active.offsetLeft + 'px');
      group.style.setProperty('--segment-top', active.offsetTop + 'px');
      group.style.setProperty('--segment-width', active.offsetWidth + 'px');
      group.style.setProperty('--segment-height', active.offsetHeight + 'px');
    });
  }
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; syncSegments(); });
  };
  const segments = new MutationObserver(schedule);
  segments.observe(document.body, { subtree:true, childList:true, attributes:true, attributeFilter:['class'] });
  window.addEventListener('resize', schedule, options);
  listeners.signal.addEventListener('abort', () => { segments.disconnect(); cancelAnimationFrame(frame); });
  syncSegments();
  animateTabs(listeners.signal);
  actionMotion(listeners.signal);
}
ws.addSettings({ section:'appearance', items:[{label:'Animations', type:'select', options:presets,
  get:()=>mode, set:value=>{activate(value); ws.storage.set('preset',mode);} }] });
activate(ws.storage.get('preset') || 'original');
module.exports = { deactivate(){ activate('original'); } };












