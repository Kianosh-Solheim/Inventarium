/*
 * Inventarium – bokhylla. Bøkene som en 3D-bokhylle i eik: hver bok får en egen rygg tegnet med kode
 * (13 innbindinger, farger, skrift, emblem og bilde), valgt ut fra tittel og forfatter, så samme bok alltid
 * ser lik ut. Ingenting lagres; alt tegnes på nytt når hylla vises.
 *
 * Unntaket er bøker opts.skin kjenner igjen (Penguin Classics og Little Black Classics): de får ryggen og forsiden sin derfra.
 *
 * Shelf.mount(holder, groups, opts): groups = [{ label, books }], opts = { selected, onOpen(path), meta(book), skin(book, size), likely(book) }.
 * Three.js og skriftene lastes først når hylla vises første gang.
 */
(function () {
  'use strict';
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/js\/shelf\.js.*$/, '');
  let ready = null, inst = null;

  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = () => no(new Error('Kunne ikke laste ' + src)); document.head.append(s); }); }
  function load() {
    if (ready) return ready;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = BASE + 'fonts/shelf/shelf-fonts.css'; document.head.append(css);
    ready = (window.THREE ? Promise.resolve() : loadScript('lib/three/three.min.js'))
      .then(() => Promise.all([THREE.OrbitControls ? 0 : loadScript('lib/three/OrbitControls.js'), THREE.RoundedBoxGeometry ? 0 : loadScript('lib/three/RoundedBoxGeometry.js')]))
      .then(() => {
        const fonts = ['400 40px "Abril Fatface"', '400 40px "Bebas Neue"', '700 40px "Bodoni Moda"', 'italic 500 40px "Bodoni Moda"', '600 40px Cinzel', '400 40px "DM Serif Display"', 'italic 400 40px "Libre Baskerville"', '600 40px "Space Grotesk"', '700 40px "Space Grotesk"', 'italic 600 40px "Cormorant Garamond"', '600 40px "Cormorant Garamond"', '700 40px "Josefin Sans"', '600 40px "Josefin Sans"', '600 40px Oswald', '500 40px Oswald', '900 40px "Playfair Display"', '700 40px "Playfair Display"', '500 20px Inter', '600 20px Inter', '400 20px "Instrument Serif"'];
        return Promise.race([Promise.all(fonts.map(f => document.fonts.load(f))).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
      });
    ready.catch(() => { ready = null; });
    return ready;
  }

  function create() {
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage=document.createElement('div');stage.className='shelfstage';stage.setAttribute('role','group');stage.setAttribute('aria-label','Bokhylle');
const platesEl=document.createElement('div');platesEl.className='shelfplates';
const tip=document.createElement('div');tip.className='shelftip';
stage.append(platesEl,tip);
let cur=[],selPath=null,opts={},running=false;

/* ---------- the look of each book (same code as the standalone bookshelf) ---------- */
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
const rng=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const SERIES=['Cloth and foil','Mid-century','Riso print','Paperback','Typographic','Art deco','Marbled','Swiss','Botanical','Pulp','Illustrated','Leather','Woodcut'];
const WEIGHTS=[11,9,8,7,7,7,7,8,8,6,11,6,6],WSUM=WEIGHTS.reduce((a,b)=>a+b,0);
const CLOTH=['#6d1a24','#1d4436','#1b2a4a','#4a2340','#24414f','#34444d','#5a3a22','#2c2c30','#7d2f1c'];
const MID=[['#e2462c','#f2b134','#1f6f78','#efe7d6'],['#2d5d7b','#f4a259','#bc4b51','#f3ead8'],['#3a7d44','#f6d55c','#ed553b','#f1ecdf'],['#5b4b8a','#f0a6ca','#f7d08a','#f4efe6'],['#1f2b45','#e2462c','#f2b134','#e9dfcc']];
const RISO=[['#ff48b0','#0078bf'],['#ff6c2f','#00838a'],['#ffd23f','#3255a4'],['#f15060','#00a95c'],['#765ba7','#ff7477'],['#ff6c2f','#1f2b45']];
const PAPER=[['#1f6f78','#f6f1e6'],['#c8553d','#f6f1e6'],['#2f4858','#f3ece0'],['#e0a526','#f8f3e8'],['#6b8f71','#f6f1e6'],['#7d3c5c','#f5efe4']];
const TYPO=[['#f2b134','#1d1b19','#e2462c'],['#e2462c','#fbf6ea','#1d1b19'],['#1d1b19','#f2ead8','#e2462c'],['#cfe0d8','#1f2b45','#e2462c'],['#2d5d7b','#f6d55c','#fbf6ea'],['#f0a6ca','#5b1a3a','#1d1b19']];
const DECO=['#0f3b33','#14161c','#1b2a4a','#5a1428','#2a1f3d'];
const MARBLE=[['#1d3557','#e9c46a','#a8dadc','#f1ece0'],['#6d1a24','#2a4d69','#e8d5b7','#f4ecd8'],['#264653','#e76f51','#f4a261','#efe6d2'],['#3d2b56','#c06c84','#f8b195','#f4ecdf'],['#2f3e2c','#b08d57','#d9cbb0','#f3ede0']];
const SWISS=[['#f4f1ea','#e2462c','#1d1b19'],['#1d1b19','#f2b134','#f4f1ea'],['#2d5d7b','#e2462c','#f4f1ea'],['#f2b134','#f4f1ea','#1d1b19'],['#e9e4da','#1f6f78','#1d1b19'],['#c8341f','#f4f1ea','#1d1b19']];
const BOTAN=[['#f2ece0','#3a5a40','#b5543a'],['#e9efe6','#2f4858','#d98c8c'],['#1f3d2b','#e9dcc0','#e0a526'],['#f4ead8','#6b8f71','#7d3c5c'],['#2b2d42','#c9d6b8','#ef8354']];
const PULP=[['#f2b134','#c8341f','#1d1b19'],['#e2462c','#f6d55c','#1d1b19'],['#1f6f78','#f6d55c','#f4efe6'],['#f4efe6','#c8341f','#1d1b19'],['#1d1b19','#f2b134','#f4efe6']];
// illustrated: sky, far, near, accent, light, band, ink
const ILLUS=[['#f6c28b','#d17a4a','#5b3a29','#2d2a32','#fff1d0','#f4ead8','#2d2a32'],['#9fd3dc','#4f8fa6','#1f4e5f','#e76f51','#fdf6e3','#fdf6e3','#1f4e5f'],['#1c2541','#3a506b','#0b132b','#f2c14e','#f6e7b4','#0b132b','#f6e7b4'],['#e8d6cb','#b79c8c','#6b4f4f','#c8553d','#fbf3ea','#f6ede4','#3a2b2b'],['#c9e4ca','#87bba2','#364958','#f2a65a','#f7f4e8','#f7f4e8','#364958'],['#ffcdb2','#e5989b','#6d6875','#b5838d','#fff4ec','#fff4ec','#4a4453']];
const LEATHER=['#5a2a1a','#3b2416','#1f3326','#4a1c22','#2a2a34','#1e2a3a'];
const WOOD=['#b3321c','#1f4e79','#2f6b3b','#8a5a1c'];
const PALS=[CLOTH,MID,RISO,PAPER,TYPO,DECO,MARBLE,SWISS,BOTAN,PULP,ILLUS,LEATHER,WOOD];
const GOLD='#d9b45a';
const swatchOf=(k,p)=>[[p,GOLD],[p[0],p[1],p[3]],p,[p[0],p[1]],p,[p,GOLD],[p[0],p[1],p[2]],p,p,p,[p[0],p[1],p[3]],[p,GOLD],['#efe6d2',p]][k];
const TFONTS=[['Cormorant','italic 600 X "Cormorant Garamond",Georgia,serif'],['Bodoni','italic 500 X "Bodoni Moda",Didot,serif'],['Baskerville','italic 400 X "Libre Baskerville",Georgia,serif'],['Bodoni Bold','700 X "Bodoni Moda",Didot,serif'],['Playfair','900 X "Playfair Display",Georgia,serif'],['Abril','400 X "Abril Fatface",Georgia,serif'],['DM Serif','400 X "DM Serif Display",Georgia,serif'],['Cinzel','600 X Cinzel,serif'],['Josefin','700 X "Josefin Sans",sans-serif'],['Oswald','600 X Oswald,"Arial Narrow",sans-serif'],['Bebas','400 X "Bebas Neue",Oswald,sans-serif'],['Space','700 X "Space Grotesk",Inter,sans-serif'],['Inter','600 X Inter,sans-serif'],['Garamond caps','600 X "Cormorant Garamond",Georgia,serif']];
const FINISH=['clean','cloth','paper','leather','worn'];
function nativeFont(s){const f=s.ff||0,F=FONT;return[F.serifItal[f],F.geo[f],F.cond[f],F.display[f],F.cond[f],F.geo[f],F.serifItal[f],F.grot[f],F.serifItal[f],[F.cond[0],F.cond[1],F.display[1]][f],[F.geo[0],F.display[2],F.serifItal[1]][f],F.serifCaps[(f+1)%3],[F.display[1],F.display[2],F.cond[1]][f]][s.series]}
function fontIndex(face){let i=TFONTS.findIndex(t=>t[1]===face);if(i<0){const fam=(face.match(/X\s+"?([^",]+)/)||[])[1],it=/italic/.test(face);i=TFONTS.findIndex(t=>t[1].includes(fam)&&/italic/.test(t[1])===it);if(i<0)i=TFONTS.findIndex(t=>t[1].includes(fam))}return i}
const USES_EMBLEM=[0,1,2,3,11],USES_PICTURE=[1,10,12];
const FONT={
  serifItal:['italic 600 X "Cormorant Garamond",Georgia,serif','italic 500 X "Bodoni Moda",Didot,serif','italic 400 X "Libre Baskerville",Georgia,serif'],
  serifCaps:['600 X "Cormorant Garamond",Georgia,serif','600 X Cinzel,serif','700 X "Bodoni Moda",Didot,serif'],
  display:['900 X "Playfair Display",Georgia,serif','400 X "Abril Fatface",Georgia,serif','400 X "DM Serif Display",Georgia,serif'],
  cond:['600 X Oswald,"Arial Narrow",sans-serif','400 X "Bebas Neue",Oswald,sans-serif','700 X "Space Grotesk",Inter,sans-serif'],
  geo:['700 X "Josefin Sans",sans-serif','600 X "Space Grotesk",Inter,sans-serif','600 X Cinzel,serif'],
  grot:['600 X Inter,sans-serif','600 X "Space Grotesk",Inter,sans-serif','700 X "Josefin Sans",sans-serif']};
// emblems and pictures that suit the book: the first matching word in the title picks one
const MOTIFS=12,SCENES=8;
const MOTIF_WORDS=[[2,/\b(sea|ocean|wave|waves|whale|moby|water|river|tide|ship|island|shore|drown)/],[0,/\b(moon|night|dark|darkness|dream|sleep|midnight|shadow)/],[8,/\b(space|galaxy|mars|martian|planet|foundation|solaris|hail|star|stars|stellar|fifth season)/],[3,/\b(tree|trees|forest|wood|woods|leaf|garden|grass|sweetgrass|overstory|flower|rose|bloom|tinker creek)/],[1,/\b(mountain|hill|road|earth|land|peak|west|dune|desert|eden|wrath|dove|meridian)/],[4,/\b(sun|day|light|summer|gold|golden)/],[6,/\b(bird|hawk|wing|wind|sparrow|crow|feather|mockingbird|wizard)/],[7,/\b(time|tomorrow|hour|clock|history|age|ending|remains|years)/],[9,/\b(heart|love|pride|persuasion|emma|normal people|romance)/],[10,/\b(key|secret|mystery|murder|house|door|room|trial|name of)/],[11,/\b(fire|flame|burn|wolf|blood|crime|war)/]];
const SCENE_WORDS=[[0,/\b(sea|ocean|whale|moby|ship|island|shore|tide|life of pi|sparrow)/],[1,/\b(forest|wood|woods|tree|trees|overstory|wolf|pine|north|gilead|stoner|earthsea)/],[2,/\b(city|cities|moscow|london|paris|street|house|room|club|gatsby)/],[3,/\b(star|stars|space|galaxy|foundation|solaris|hail|night|neuromancer|hitchhiker|dispossessed|left hand)/],[4,/\b(bird|hawk|mockingbird|wings|crow|sky|flight|waves)/],[5,/\b(wave|waves|water|river|storm|tide|fifth season)/],[6,/\b(dune|desert|sand|meridian|road|west|martian|mars|wrath|dove)/],[7,/\b(garden|flower|rose|sweetgrass|bloom|tinker|grass|hamnet|chemistry)/]];
function spec(b){
  const k=b.title.toLowerCase()+'|'+(b.author||'').toLowerCase(),r=rng(hash(k));
  let u=r()*WSUM,auto=0;while(u>WEIGHTS[auto]){u-=WEIGHTS[auto];auto++}
  const pages=b.pages||Math.round(200+r()*280),low=' '+b.title.toLowerCase()+' ';
  let motif=Math.floor(r()*MOTIFS);for(const [m,re] of MOTIF_WORDS)if(re.test(low)){motif=m;break}
  let scn=Math.floor(r()*SCENES);for(const [m,re] of SCENE_WORDS)if(re.test(low)){scn=m;break}
  const s={...b,auto,t:Math.min(.36,Math.max(.12,.07+pages/2400)),h:.92+r()*.34,d:.74+r()*.1,motif,scn,seed:Math.floor(r()*1e9)};
  const series=s.series=b.cover>=0&&b.cover<SERIES.length?b.cover:auto,q=b.v?rng(hash(k)+b.v*7919+series):r;
  if(b.v){s.motif=Math.floor(q()*MOTIFS);s.scn=Math.floor(q()*SCENES);s.seed=Math.floor(q()*1e9)}
  s.layout=Math.floor(q()*3);s.ff=Math.floor(q()*3);s.wear=q()<.28?.25+q()*.6:0;s.imprint=Math.floor(q()*4);
  const P=PALS[series],pi=Math.floor(q()*P.length),p=P[b.col>=0?b.col%P.length:pi];s.colIdx=b.col>=0?b.col%P.length:pi;
  if(series===0){s.bg=p;s.label=q()<.5}
  else if(series===1){s.pal=p;s.bg=p[3];s.scene=Math.floor(q()*6)}
  else if(series===2){s.ink=p;s.bg='#f3ede2'}
  else if(series===3){s.bg=p[0];s.paper=p[1]}
  else if(series===4){s.pal=p;s.bg=p[0]}
  else if(series===5){s.bg=p}
  else if(series===6){s.pal=p;s.leather=pick(q,CLOTH);s.bg=p[3]}
  else if(series===7){s.pal=p;s.bg=p[0];s.shape=Math.floor(q()*4)}
  else if(series===8){s.pal=p;s.bg=p[0]}
  else if(series===9){s.pal=p;s.bg=p[0];s.no=1+Math.floor(q()*98)}
  else if(series===10){s.pal=p;s.bg=p[5]}
  else if(series===11){s.bg=p;s.label=q()<.5}
  else{s.bg='#efe6d2';s.red=p}
  // your choices win over the suggested look
  if(b.motif>=0){s.motif=b.motif;if(series===1)s.scene=4;if(series===2)s.layout=1}
  if(b.scn>=0){s.scn=b.scn;if(series===1)s.scene=5}
  s.tfont=b.font>=0?TFONTS[b.font][1]:null;s.finish=b.finish||'';
  if(s.finish==='worn')s.wear=.85;else if(s.finish)s.wear=0;
  s.key=series===1?s.pal[0]:series===2?s.ink[1]:series===6?s.leather:series===10?s.pal[1]:series===12?s.red:s.bg;
  s.coverCol=series===2?s.ink[1]:series===6?s.leather:series===1?s.pal[0]:series===10?s.pal[2]:series===12?'#2a2622':s.bg;
  return s;
}
const hue=hex=>{const n=parseInt(hex.slice(1),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;if(d<.12)return 400+(1-mx)*50;let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return(h*60+360)%360};

/* ---------- lettering that copes with any title ---------- */
const PX=520;
const surname=a=>(String(a||'').split(/\s+/).pop()||'');
const CJK=/[぀-ヿ㐀-鿿가-힯＀-￯]/;
const cased=str=>str.toUpperCase()!==str.toLowerCase();
function setF(x,font,sz,track){x.font=font.replace('X',sz.toFixed(1)+'px');if('letterSpacing' in x)x.letterSpacing=(track?sz*track:0)+'px'}
function split2(str){const w=str.split(/\s+/);if(w.length<2)return null;let best=null;for(let i=1;i<w.length;i++){const a=w.slice(0,i).join(' '),b=w.slice(i).join(' '),d=Math.abs(a.length-b.length);if(!best||d<best.d)best={a,b,d}}return[best.a,best.b]}
// runs text down the spine; wraps to two lines when that reads bigger, stacks CJK upright, trims only as a last resort
function vtext(x,str,font,size,cx,y0,y1,color,track,o={}){
  str=String(str||'').replace(/\s+/g,' ').trim();if(!str||y1-y0<8)return;
  const L=y1-y0,W=o.w||size*2.3,min=o.min||9;
  x.save();x.fillStyle=color;x.textBaseline='middle';
  if(CJK.test(str)){const ch=[...str.replace(/\s+/g,'')],sz=Math.max(min,Math.min(W*.78,L/ch.length*.9,size*1.1));setF(x,font,sz,0);x.textAlign='center';
    const n=Math.min(ch.length,Math.floor(L/(sz*1.02))),step=Math.min(sz*1.06,L/n),st=(y0+y1)/2-step*(n-1)/2;
    for(let i=0;i<n;i++)x.fillText(i===n-1&&n<ch.length?'…':ch[i],cx,st+i*step);x.restore();return}
  if(o.upper&&cased(str))str=str.toUpperCase();
  const start=o.align==='start',end=o.align==='end';x.textAlign=start?'left':end?'right':'center';
  x.translate(cx,(y0+y1)/2);x.rotate(Math.PI/2);const ax=start?-L/2:end?L/2:0;
  setF(x,font,size,track);const tw=x.measureText(str).width,one=tw>L?size*L/tw:size;
  let two=0,parts=null;
  if(tw>L&&o.lines!==1){parts=split2(str);if(parts){const s2=Math.min(size,W*.42);setF(x,font,s2,track);const m=Math.max(x.measureText(parts[0]).width,x.measureText(parts[1]).width);two=m>L?s2*L/m:s2}}
  if(parts&&two>one*1.12&&two>=min){setF(x,font,two,track);const g=two*.56;x.fillText(parts[0],ax,-g,L);x.fillText(parts[1],ax,g,L)}
  else{const sz=Math.max(min,one);setF(x,font,sz,track);let t=str;
    if(x.measureText(t).width>L*1.25){while(t.length>2&&x.measureText(t+'…').width>L*1.25)t=t.slice(0,-1);t=t.trimEnd()+'…'}
    x.fillText(t,ax,0,L)}
  x.restore();
}
// horizontal stacked words for fat spines; returns false when the title won't sit well that way
function htext(x,str,font,cx,y0,y1,maxW,color,o={}){
  str=String(str||'').trim();if(!str||CJK.test(str))return false;if(o.upper&&cased(str))str=str.toUpperCase();
  const words=str.split(/\s+/);if(words.length>(o.maxWords||4))return false;
  setF(x,font,100,o.track);const wid=Math.max(...words.map(w=>x.measureText(w).width));
  const sz=Math.min(maxW/wid*100,(y1-y0)/(words.length*1.02),o.max||999);if(sz<(o.min||15))return false;
  setF(x,font,sz,o.track);x.save();x.fillStyle=color;x.textAlign='center';x.textBaseline='middle';
  const st=o.top?y0+sz/2:(y0+y1)/2-sz*(words.length-1)/2;words.forEach((w,i)=>x.fillText(w,cx,st+i*sz,maxW));x.restore();return true;
}

/* ---------- surfaces ---------- */
function grain(x,w,h,amt){const d=x.getImageData(0,0,w,h),p=d.data;for(let i=0;i<p.length;i+=4){const n=(Math.random()-.5)*amt;p[i]+=n;p[i+1]+=n;p[i+2]+=n}x.putImageData(d,0,0)}
function linen(x,w,h){x.save();for(let y=0;y<h;y+=2){x.fillStyle=y%4?'rgba(255,255,255,.05)':'rgba(0,0,0,.08)';x.fillRect(0,y,w,1)}for(let i=0;i<w;i+=3){x.fillStyle='rgba(0,0,0,.05)';x.fillRect(i,0,1,h)}x.restore()}
function fibers(x,w,h,r,dark){x.save();x.lineWidth=.7;for(let i=0;i<w*h/260;i++){const px=r()*w,py=r()*h,a=r()*Math.PI,l=3+r()*9;x.strokeStyle=dark?`rgba(60,40,20,${.05+r()*.08})`:`rgba(255,255,255,${.06+r()*.1})`;x.beginPath();x.moveTo(px,py);x.lineTo(px+Math.cos(a)*l,py+Math.sin(a)*l);x.stroke()}x.restore()}
function pebble(x,w,h,r){x.save();for(let i=0;i<w*h/30;i++){const px=r()*w,py=r()*h,rr=1+r()*2.6;x.fillStyle=r()<.5?`rgba(0,0,0,${.1+r()*.14})`:`rgba(255,235,210,${.04+r()*.07})`;x.beginPath();x.ellipse(px,py,rr,rr*(.6+r()*.5),r()*3,0,7);x.fill()}x.restore()}
function weave(x,w,h){x.save();for(let y=0;y<h;y+=4)for(let i=(y/4%2)*4;i<w;i+=8){x.fillStyle='rgba(255,255,255,.05)';x.fillRect(i,y,4,2);x.fillStyle='rgba(0,0,0,.06)';x.fillRect(i+4,y+2,4,2)}x.restore()}
function ridge(x,w,y,hh){const g=x.createLinearGradient(0,y-hh,0,y+hh);g.addColorStop(0,'rgba(0,0,0,.35)');g.addColorStop(.45,'rgba(255,255,255,.22)');g.addColorStop(.6,'rgba(255,255,255,.1)');g.addColorStop(1,'rgba(0,0,0,.4)');x.fillStyle=g;x.fillRect(0,y-hh,w,hh*2)}
function goldOn(x,w,h){const g=x.createLinearGradient(0,0,w,h*.3);['#8d6a22','#f5df98','#b48a32','#fbeab0','#9a7426'].forEach((c,i)=>g.addColorStop(i/4,c));return g}
function marble(x,w,h,pal,seed){
  const r=rng(seed),d=x.createImageData(w,h),p=d.data,cols=pal.slice(0,4).map(c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
  const a=.02+r()*.03,b=.05+r()*.06,c=2+r()*3,ph=r()*9;
  for(let y=0;y<h;y++)for(let i=0;i<w;i++){const v=Math.sin(y*a+Math.sin(i*b+y*.012+ph)*c+Math.sin((i+y)*.021)*1.6),t=(v+1)*2,k=Math.min(3,Math.floor(t)),f=t-k,o=(y*w+i)*4,A=cols[k],B=cols[(k+1)%4],m=f<.82?0:(f-.82)/.18;
    p[o]=A[0]+(B[0]-A[0])*m;p[o+1]=A[1]+(B[1]-A[1])*m;p[o+2]=A[2]+(B[2]-A[2])*m;p[o+3]=255}
  x.putImageData(d,0,0);
}

/* ---------- emblems ---------- */
function motif(x,m,cx,cy,R,c,bg){
  x.save();x.fillStyle=c;x.strokeStyle=c;x.lineWidth=Math.max(2,R*.12);x.lineCap='round';x.lineJoin='round';x.beginPath();
  if(m===0){x.arc(cx,cy,R*.8,0,7);x.fill();x.fillStyle=bg;x.beginPath();x.arc(cx+R*.35,cy-R*.2,R*.68,0,7);x.fill();x.fillStyle=c;[[-.62,-.9],[.7,.78],[-.85,.62]].forEach(([a,b])=>{x.beginPath();x.arc(cx+a*R,cy+b*R,R*.09,0,7);x.fill()})}
  else if(m===1){x.moveTo(cx-R,cy+R*.6);x.lineTo(cx-R*.3,cy-R*.7);x.lineTo(cx+.05*R,cy-R*.1);x.lineTo(cx+R*.4,cy-R*.5);x.lineTo(cx+R,cy+R*.6);x.closePath();x.fill()}
  else if(m===2){for(let k=-1;k<=1;k++){x.beginPath();for(let i=0;i<=20;i++){const px=cx-R+i*R/10,py=cy+k*R*.5+Math.sin(i/20*Math.PI*3)*R*.14;i?x.lineTo(px,py):x.moveTo(px,py)}x.stroke()}}
  else if(m===3){x.moveTo(cx,cy+R);x.quadraticCurveTo(cx-R*.2,cy,cx+R*.1,cy-R);x.stroke();[[-.5,.4,-.6],[.45,0,.6],[-.4,-.45,-.6]].forEach(([a,b,o])=>{x.beginPath();x.ellipse(cx+a*R,cy+b*R,R*.38,R*.16,o,0,7);x.fill()})}
  else if(m===4){x.arc(cx,cy,R*.42,0,7);x.fill();for(let i=0;i<12;i++){const a=i/12*Math.PI*2,e=i%2?.8:.98;x.beginPath();x.moveTo(cx+Math.cos(a)*R*.6,cy+Math.sin(a)*R*.6);x.lineTo(cx+Math.cos(a)*R*e,cy+Math.sin(a)*R*e);x.stroke()}}
  else if(m===5){const d=k=>{x.beginPath();x.moveTo(cx,cy-R*k);x.lineTo(cx+R*k*.7,cy);x.lineTo(cx,cy+R*k);x.lineTo(cx-R*k*.7,cy);x.closePath()};d(1);x.stroke();d(.42);x.fill()}
  else if(m===6){x.lineWidth=Math.max(2,R*.14);x.arc(cx-R*.42,cy+R*.1,R*.45,Math.PI*1.1,Math.PI*1.9);x.stroke();x.beginPath();x.arc(cx+R*.42,cy+R*.1,R*.45,Math.PI*1.1,Math.PI*1.9);x.stroke()}
  else if(m===7){x.moveTo(cx-R*.6,cy-R);x.lineTo(cx+R*.6,cy-R);x.lineTo(cx,cy);x.closePath();x.fill();x.beginPath();x.moveTo(cx-R*.6,cy+R);x.lineTo(cx+R*.6,cy+R);x.lineTo(cx,cy);x.closePath();x.stroke();x.beginPath();x.moveTo(cx-R*.25,cy+R);x.lineTo(cx+R*.25,cy+R);x.lineTo(cx,cy+R*.6);x.fill()}
  else if(m===8){for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?R*.42:R;x.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr)}x.closePath();x.fill()}
  else if(m===9){x.moveTo(cx,cy+R*.85);x.bezierCurveTo(cx-R*1.3,cy+R*.05,cx-R*.6,cy-R*1.05,cx,cy-R*.35);x.bezierCurveTo(cx+R*.6,cy-R*1.05,cx+R*1.3,cy+R*.05,cx,cy+R*.85);x.fill()}
  else if(m===10){x.arc(cx,cy-R*.55,R*.38,0,7);x.stroke();x.beginPath();x.moveTo(cx,cy-R*.17);x.lineTo(cx,cy+R);x.moveTo(cx,cy+R*.6);x.lineTo(cx+R*.35,cy+R*.6);x.moveTo(cx,cy+R*.88);x.lineTo(cx+R*.28,cy+R*.88);x.stroke()}
  else{x.moveTo(cx,cy-R);x.bezierCurveTo(cx+R*.2,cy-R*.4,cx+R*.75,cy-R*.1,cx+R*.55,cy+R*.45);x.bezierCurveTo(cx+R*.4,cy+R*.95,cx-R*.4,cy+R*.95,cx-R*.55,cy+R*.45);x.bezierCurveTo(cx-R*.7,cy,cx-R*.15,cy-R*.3,cx,cy-R);x.fill();x.fillStyle=bg;x.beginPath();x.ellipse(cx,cy+R*.45,R*.2,R*.34,0,0,7);x.fill()}
  x.restore();
}
function imprint(x,kind,cx,cy,R,c){x.save();x.strokeStyle=x.fillStyle=c;x.lineWidth=Math.max(1.5,R*.14);x.beginPath();
  if(kind===0){x.arc(cx,cy,R,0,7);x.stroke();x.beginPath();x.arc(cx,cy,R*.35,0,7);x.fill()}
  else if(kind===1){x.rect(cx-R*.8,cy-R*.8,R*1.6,R*1.6);x.stroke();x.beginPath();x.moveTo(cx-R*.8,cy+R*.8);x.lineTo(cx+R*.8,cy-R*.8);x.stroke()}
  else if(kind===2){x.moveTo(cx-R,cy+R*.7);x.lineTo(cx-R,cy-R*.1);x.lineTo(cx,cy-R);x.lineTo(cx+R,cy-R*.1);x.lineTo(cx+R,cy+R*.7);x.closePath();x.fill()}
  else{x.ellipse(cx,cy,R*.9,R*.55,0,0,7);x.fill()}
  x.restore()}

/* ---------- little pictures: c = [sky, far, near, accent, light] ---------- */
function picture(x,k,X,Y,W,H,c,seed){
  const r=rng(seed);x.save();x.beginPath();x.rect(X,Y,W,H);x.clip();
  const sky=x.createLinearGradient(0,Y,0,Y+H);sky.addColorStop(0,c[0]);sky.addColorStop(1,c[4]);x.fillStyle=k===3?c[2]:sky;x.fillRect(X,Y,W,H);
  const ridge=(yb,amp,col,f,ph)=>{x.fillStyle=col;x.beginPath();x.moveTo(X,Y+H);for(let i=0;i<=W;i+=2)x.lineTo(X+i,Y+H*yb-Math.abs(Math.sin(i/W*f+ph))*H*amp);x.lineTo(X+W,Y+H);x.closePath();x.fill()};
  const disc=(px,py,rr,col)=>{x.fillStyle=col;x.beginPath();x.arc(px,py,rr,0,7);x.fill()};
  if(k===0){disc(X+W*(.3+r()*.4),Y+H*.3,W*.2,c[4]);x.fillStyle=c[1];x.fillRect(X,Y+H*.58,W,H*.42);x.strokeStyle=c[4];x.lineWidth=1.5;
    for(let j=0;j<7;j++){x.beginPath();for(let i=0;i<=W;i+=3)x.lineTo(X+i,Y+H*(.64+j*.055)+Math.sin(i*.25+j)*2);x.stroke()}
    const bx=X+W*(.25+r()*.4),by=Y+H*.6;x.fillStyle=c[3];x.beginPath();x.moveTo(bx-W*.18,by-H*.015);x.lineTo(bx+W*.18,by-H*.015);x.lineTo(bx+W*.12,by+H*.03);x.lineTo(bx-W*.12,by+H*.03);x.fill();
    x.fillStyle=c[4];x.beginPath();x.moveTo(bx,by-H*.02);x.lineTo(bx,by-H*.2);x.lineTo(bx+W*.15,by-H*.03);x.fill();x.fillStyle=c[3];x.fillRect(bx-1,by-H*.2,2,H*.18)}
  else if(k===1){disc(X+W*.7,Y+H*.18,W*.14,c[4]);ridge(.62,.12,c[1],3,r()*3);
    for(let j=0;j<9;j++){const px=X+r()*W,ht=H*(.22+r()*.22),bw=W*(.13+r()*.08),by=Y+H*(.78+r()*.18);x.fillStyle=j%3?c[2]:c[3];for(let t=0;t<4;t++){const yy=by-ht*t/4;x.beginPath();x.moveTo(px-bw*(1-t*.2),yy);x.lineTo(px+bw*(1-t*.2),yy);x.lineTo(px,yy-ht*.45);x.fill()}}
    x.fillStyle=c[2];x.fillRect(X,Y+H*.92,W,H*.08)}
  else if(k===2){disc(X+W*.3,Y+H*.2,W*.12,c[4]);let px=X;while(px<X+W){const bw=W*(.12+r()*.2),bh=H*(.25+r()*.4);x.fillStyle=r()<.5?c[1]:c[2];x.fillRect(px,Y+H-bh,bw-1,bh);
      x.fillStyle=c[4];for(let yy=Y+H-bh+5;yy<Y+H-6;yy+=7)for(let xx=px+3;xx<px+bw-4;xx+=5)if(r()<.45)x.fillRect(xx,yy,2,3);px+=bw}
    x.fillStyle=c[3];x.fillRect(X,Y+H*.95,W,H*.05)}
  else if(k===3){for(let i=0;i<60;i++)disc(X+r()*W,Y+r()*H,r()*1.3+.3,c[4]);const pts=Array.from({length:5},()=>[X+W*(.15+r()*.7),Y+H*(.15+r()*.6)]);
    x.strokeStyle=c[4];x.globalAlpha=.7;x.lineWidth=1;x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.stroke();x.globalAlpha=1;pts.forEach(([a,b])=>disc(a,b,2.6,c[3]));
    disc(X+W*.75,Y+H*.82,W*.1,c[3]);x.fillStyle=c[2];x.beginPath();x.arc(X+W*.79,Y+H*.8,W*.1,0,7);x.fill()}
  else if(k===4){ridge(.7,.15,c[1],2,r()*3);ridge(.86,.1,c[2],3,r()*3);x.strokeStyle=c[3];x.lineWidth=1.6;
    for(let i=0;i<9;i++){const px=X+W*(.15+r()*.7),py=Y+H*(.12+r()*.4),s=W*(.04+r()*.05);x.beginPath();x.moveTo(px-s,py-s*.4);x.quadraticCurveTo(px-s*.4,py-s*.5,px,py);x.quadraticCurveTo(px+s*.4,py-s*.5,px+s,py-s*.4);x.stroke()}}
  else if(k===5){disc(X+W*.7,Y+H*.2,W*.12,c[3]);ridge(.7,.08,c[2],1.2,.3);x.fillStyle=c[1];x.beginPath();x.moveTo(X,Y+H);x.lineTo(X,Y+H*.55);
    x.bezierCurveTo(X+W*.2,Y+H*.25,X+W*.85,Y+H*.2,X+W*.9,Y+H*.45);x.bezierCurveTo(X+W*.7,Y+H*.38,X+W*.6,Y+H*.48,X+W*.7,Y+H*.58);x.lineTo(X+W,Y+H*.75);x.lineTo(X+W,Y+H);x.fill();
    for(let i=0;i<14;i++)disc(X+W*(.55+i*.025),Y+H*(.33+Math.sin(i*.6)*.05+i*.012),W*(.035-i*.0015),c[4]);x.strokeStyle=c[4];x.lineWidth=1.2;for(let j=0;j<4;j++){x.beginPath();x.arc(X+W*.45,Y+H*.62,W*(.2+j*.08),Math.PI*1.1,Math.PI*1.7);x.stroke()}}
  else if(k===6){disc(X+W*.5,Y+H*.3,W*.26,c[3]);ridge(.62,.1,c[1],2,1);ridge(.78,.12,c[2],2.5,2);x.strokeStyle=c[4];x.globalAlpha=.4;for(let j=0;j<5;j++){x.beginPath();for(let i=0;i<=W;i+=3)x.lineTo(X+i,Y+H*(.82+j*.03)+Math.sin(i*.08+j)*3);x.stroke()}x.globalAlpha=1}
  else{x.fillStyle=c[1];x.fillRect(X,Y+H*.82,W,H*.18);for(let i=0;i<6;i++){const px=X+W*(.1+i*.16+r()*.05),top=Y+H*(.25+r()*.35);x.strokeStyle=c[2];x.lineWidth=2;x.beginPath();x.moveTo(px,Y+H*.84);x.quadraticCurveTo(px+(r()-.5)*W*.2,(top+Y+H)/2,px,top);x.stroke();
      x.fillStyle=c[2];x.beginPath();x.ellipse(px+5,(top+Y+H*.84)/2,6,2.5,-.6,0,7);x.fill();x.fillStyle=i%2?c[3]:c[4];for(let p=0;p<5;p++){const a=p/5*Math.PI*2;x.beginPath();x.ellipse(px+Math.cos(a)*5,top+Math.sin(a)*5,4.5,2.5,a,0,7);x.fill()}disc(px,top,2.5,c[2])}}
  x.restore();
}

/* ---------- the thirteen bindings ---------- */
function drawSpine(s){
  const w=Math.max(64,Math.round(s.t*PX)),h=Math.round(s.h*PX),c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d'),T=s.title,A=s.author||'',r=rng(s.seed),fat=s.t>.24,ff=s.ff||0,TF=f=>s.tfont||f;let mask=null;
  const foil=fn=>{if(!mask){mask=document.createElement('canvas');mask.width=w;mask.height=h;const m=mask.getContext('2d');m.fillStyle='#000';m.fillRect(0,0,w,h)}fn(x,goldOn(x,w,h),s.bg);fn(mask.getContext('2d'),'#fff','#000')};
  const V=(str,font,size,y0,y1,col,track,o={})=>vtext(x,str,font,size,w/2,y0,y1,col,track,{w:w*.8,...o});
  x.fillStyle=s.bg;x.fillRect(0,0,w,h);
  if(s.series===0){                       // cloth and foil
    linen(x,w,h);const top=h*.25,bot=A?h*.75:h*.86;
    if(s.label){x.fillStyle='rgba(0,0,0,.3)';x.fillRect(w*.1,top-12,w*.8,bot-top+24)}
    foil((k,f,bg)=>{k.fillStyle=f;
      [h*.055,h*.945].forEach(y=>{k.fillRect(w*.08,y-6,w*.84,2.5);k.fillRect(w*.08,y+2,w*.84,1.2)});
      motif(k,s.motif,w/2,h*.15,w*.24,f,bg);
      if(s.label){k.strokeStyle=f;k.lineWidth=1.6;k.strokeRect(w*.1+5,top-7,w*.8-10,bot-top+14)}
      vtext(k,T,TF(FONT.serifItal[ff]),w*.5,w/2,top,bot,f,.02,{w:w*.72});
      if(A)vtext(k,surname(A),FONT.serifCaps[ff],w*.24,w/2,h*.79,h*.9,f,.16,{upper:1,lines:1,w:w*.7});
    });
    ridge(x,w,h*.11,7);ridge(x,w,h*.89,7);
  }else if(s.series===1){                 // mid-century
    const [a,b,cc]=s.pal,R=w*.42,ih=h*.4;fibers(x,w,h,r,1);x.save();x.beginPath();x.rect(0,0,w,ih);x.clip();x.fillStyle=a;x.fillRect(0,0,w,ih);
    if(s.scene===0){x.fillStyle=b;x.beginPath();x.arc(w*.5,ih*.42,R*.8,0,7);x.fill();x.fillStyle=cc;x.beginPath();x.ellipse(w*.15,ih*1.02,w*.9,ih*.34,0,0,7);x.fill();x.fillStyle=s.bg;x.beginPath();x.ellipse(w*.95,ih*1.1,w*.8,ih*.26,0,0,7);x.fill()}
    else if(s.scene===1){[b,cc,s.bg,b].forEach((col,i)=>{x.fillStyle=col;x.beginPath();x.arc(w/2,ih,w*(.46-i*.11),Math.PI,0);x.lineTo(w/2+w*(.46-i*.11),ih+1);x.fill()})}
    else if(s.scene===2){x.globalCompositeOperation='multiply';[[.35,.3,b],[.65,.5,cc],[.4,.72,s.bg]].forEach(([u,v,col])=>{x.fillStyle=col;x.beginPath();x.arc(w*u,ih*v,R*.75,0,7);x.fill()})}
    else if(s.scene===3){x.fillStyle=b;x.beginPath();x.arc(w/2,ih*.55,R,0,7);x.fill();x.fillStyle=a;for(let i=0;i<5;i++)x.fillRect(0,ih*.55+i*R*.24,w,R*.08+i*1.5);x.fillStyle=cc;x.fillRect(0,ih*.88,w,ih*.12)}
    else if(s.scene===4){x.fillStyle=cc;x.fillRect(0,ih*.62,w,ih*.38);motif(x,s.motif,w/2,ih*.34,w*.3,b,a);x.fillStyle=b;for(let i=0;i<w;i+=w/6)x.fillRect(i,ih*.62,w/12,ih*.06)}
    else picture(x,s.scn,0,0,w,ih,[a,cc,'#1d1b19',b,s.bg],s.seed);
    x.restore();
    if(!(fat&&s.layout===0&&htext(x,T,TF(FONT.geo[ff]),w/2,ih+h*.04,h*.8,w*.82,'#1d1b19',{upper:1,track:.06,max:w*.3,top:1})))
      V(T,TF(FONT.geo[ff]),w*.36,ih+h*.05,A?h*.8:h*.9,'#1d1b19',.12,{upper:1});
    if(A)V(A,'500 X Inter,sans-serif',w*.22,h*.82,h*.92,'#4a4540',0,{lines:1});
    x.fillStyle=a;x.beginPath();x.arc(w/2,h*.955,w*.07,0,7);x.fill();
  }else if(s.series===2){                 // riso print
    const [i1,i2]=s.ink,ih=h*.56;fibers(x,w,h,r,1);x.globalCompositeOperation='multiply';
    const dots=(col,shape,fn)=>{x.save();shape();x.clip();x.fillStyle=col;for(let y=0;y<ih;y+=7)for(let i=(y/7%2)*3.5;i<w+4;i+=7){const rr=fn(y);if(rr>.3){x.beginPath();x.arc(i,y,rr,0,7);x.fill()}}x.restore()};
    dots(i1,()=>{x.beginPath();x.rect(0,0,w,ih)},y=>3.2*(1-y/ih)*.9);
    if(s.layout===1)motif(x,s.motif,w*(.35+r()*.3),ih*.2,w*.22,i1,s.bg);else{x.fillStyle=i1;x.beginPath();x.arc(w*(.3+r()*.4),ih*.2,w*.2,0,7);x.fill()}
    for(let k=0;k<3;k++){const y0=ih*(.38+k*.17),off=k===1?2:0,pts=[];for(let i=0;i<=8;i++)pts.push([i*w/8,y0-r()*ih*.12]);
      const shape=()=>{x.beginPath();x.moveTo(-2+off,ih);pts.forEach(([a,b])=>x.lineTo(a+off,b+off));x.lineTo(w+2,ih);x.closePath()};
      if(k===2){x.fillStyle=i2;shape();x.fill()}else dots(i2,shape,y=>1.4+k*1.2+(y/ih)*1.8)}
    x.globalCompositeOperation='source-over';
    V(T,TF(FONT.cond[ff]),w*.44,ih+h*.04,A?h*.84:h*.95,i2,.04,{upper:1});
    if(A)V(A,'500 X Oswald,sans-serif',w*.2,h*.86,h*.96,i2,.12,{upper:1,lines:1});
  }else if(s.series===3){                 // paperback
    x.fillStyle=s.paper;x.fillRect(0,h*.24,w,h*.52);fibers(x,w,h,r,1);
    x.fillStyle='rgba(0,0,0,.12)';x.fillRect(0,h*.24,w,2);x.fillRect(0,h*.76-2,w,2);
    motif(x,s.motif,w/2,h*.12,w*.26,s.paper,s.bg);
    V(T,TF(FONT.display[ff]),w*.4,h*.27,h*.73,'#1d1b19',0);
    if(A)V(A,'500 X Inter,sans-serif',w*.22,h*.79,h*.92,s.paper,.02,{lines:1});
    imprint(x,s.imprint,w/2,h*.96,w*.08,s.paper);
  }else if(s.series===4){                 // typographic
    const [,fg,acc]=s.pal,big=(surname(A)||T);weave(x,w,h);
    if(s.layout===2){x.fillStyle=acc;x.fillRect(0,0,w,h*.08);x.fillRect(0,h*.92,w,h*.08)}
    if(!(fat&&big.length<=5&&htext(x,big,TF(FONT.cond[ff]),w/2,h*.1,h*.36,w*.86,fg,{upper:1,max:w*.45})))
      V(big,TF(FONT.cond[ff]),w*.78,h*.1,h*.6,fg,-.01,{upper:1,lines:1,w:w*.92});
    x.fillStyle=acc;x.fillRect(w*.2,h*.635,w*.6,3);
    if(A)V(T,FONT.grot[ff],w*.22,h*.67,h*.9,fg,.01);
  }else if(s.series===5){                 // art deco
    weave(x,w,h);
    foil((k,f,bg)=>{k.fillStyle=k.strokeStyle=f;
      const fy=h*.2;k.lineWidth=2;for(let i=0;i<=12;i++){const a=Math.PI+i*Math.PI/12;k.beginPath();k.moveTo(w/2,fy);k.lineTo(w/2+Math.cos(a)*w*.42,fy+Math.sin(a)*w*.42*1.6);k.stroke()}
      k.fillStyle=bg;k.beginPath();k.arc(w/2,fy,w*.14,Math.PI,0);k.fill();k.fillStyle=f;
      [.04,.06,.08].forEach((y,i)=>k.fillRect(w*(.1+i*.08),h*y,w*(.8-i*.16),2));
      k.fillRect(w*.09,h*.24,2,h*.64);k.fillRect(w*.91-2,h*.24,2,h*.64);k.fillRect(w*.14,h*.26,1.2,h*.6);k.fillRect(w*.86-1.2,h*.26,1.2,h*.6);
      vtext(k,T,TF(FONT.geo[ff]),w*.34,w/2,h*.28,A?h*.78:h*.86,f,.18,{upper:1,w:w*.64});
      if(A)vtext(k,A,'600 X "Josefin Sans",sans-serif',w*.17,w/2,h*.8,h*.87,f,.2,{upper:1,lines:1,w:w*.6});
      motif(k,5,w/2,h*.93,w*.12,f,bg);
    });
  }else if(s.series===6){                 // marbled boards, leather spine label
    marble(x,w,h,s.pal,s.seed);
    x.fillStyle=s.leather;x.fillRect(w*.06,0,w*.88,h*.075);x.fillRect(w*.06,h*.925,w*.88,h*.075);x.fillRect(w*.1,h*.22,w*.8,h*.56);
    pebble(x,w,h*.075,r);ridge(x,w,h*.04,5);ridge(x,w,h*.96,5);
    x.strokeStyle='rgba(0,0,0,.35)';x.lineWidth=2;x.strokeRect(w*.1,h*.22,w*.8,h*.56);
    foil((k,f)=>{k.strokeStyle=k.fillStyle=f;k.lineWidth=1.4;k.strokeRect(w*.1+5,h*.22+5,w*.8-10,h*.56-10);
      vtext(k,T,TF(FONT.serifItal[ff]),w*.44,w/2,h*.24,A?h*.67:h*.76,f,.02,{w:w*.66});
      if(A){k.fillRect(w*.3,h*.685,w*.4,1.2);vtext(k,surname(A),FONT.serifCaps[ff],w*.19,w/2,h*.695,h*.765,f,.14,{upper:1,lines:1,w:w*.6})}
    });
  }else if(s.series===7){                 // swiss
    const [,acc,ink]=s.pal,gy=h*.27;fibers(x,w,h,r,s.bg>'#8');x.fillStyle=acc;
    if(s.shape===0){x.beginPath();x.arc(w/2,gy*.5,w*.34,0,7);x.fill()}
    else if(s.shape===1){x.beginPath();x.arc(w/2,gy,w*.4,Math.PI,0);x.fill()}
    else if(s.shape===2){x.fillRect(w*.16,gy*.18,w*.68,w*.68)}
    else{x.beginPath();x.moveTo(w*.14,gy*.9);x.lineTo(w*.86,gy*.9);x.lineTo(w/2,gy*.12);x.closePath();x.fill()}
    x.fillStyle=ink;x.fillRect(w*.1,gy+6,w*.8,2);
    if(!(fat&&htext(x,T,TF(FONT.grot[ff]),w/2,gy+16,h*.84,w*.8,ink,{max:w*.26,top:1,maxWords:5})))
      V(T,TF(FONT.grot[ff]),w*.34,gy+18,A?h*.82:h*.93,ink,-.01,{align:'start'});
    if(A)V(A,'400 X Inter,sans-serif',w*.2,h*.84,h*.95,ink,0,{align:'end',lines:1});
  }else if(s.series===8){                 // botanical
    const [,leaf,fl]=s.pal;fibers(x,w,h,r,1);x.strokeStyle=x.fillStyle=leaf;x.lineWidth=Math.max(2,w*.03);
    const sx=y=>w/2+Math.sin(y/h*Math.PI*3+s.seed%7)*w*.16;
    x.beginPath();for(let y=h*.98;y>h*.08;y-=4)x.lineTo(sx(y),y);x.stroke();
    for(let y=h*.92,i=0;y>h*.14;y-=h*.055,i++){const side=i%2?1:-1;x.save();x.translate(sx(y),y);x.rotate(side*(.7+r()*.3));x.beginPath();x.ellipse(side*w*.13,0,w*.14,w*.05,0,0,7);x.fill();x.restore()}
    x.fillStyle=fl;for(let i=0;i<6;i++){const a=i/6*Math.PI*2;x.beginPath();x.ellipse(sx(h*.08)+Math.cos(a)*w*.09,h*.08+Math.sin(a)*w*.09,w*.08,w*.045,a,0,7);x.fill()}
    for(let i=0;i<5;i++){x.beginPath();x.arc(sx(h*(.84-i*.12))+(i%2?1:-1)*w*.2,h*(.84-i*.12),w*.035,0,7);x.fill()}
    x.fillStyle=leaf;x.beginPath();x.arc(sx(h*.08),h*.08,w*.05,0,7);x.fill();
    const y0=h*.3,y1=h*.74;x.fillStyle=s.bg;x.fillRect(w*.14,y0,w*.72,y1-y0);x.strokeStyle=leaf;x.lineWidth=1.5;x.strokeRect(w*.14,y0,w*.72,y1-y0);x.strokeRect(w*.14+4,y0+4,w*.72-8,y1-y0-8);
    V(T,TF(FONT.serifItal[ff]),w*.42,y0+10,A?y1-(y1-y0)*.2:y1-10,leaf,.02,{w:w*.6});
    if(A)V(surname(A),FONT.serifCaps[ff],w*.19,y1-(y1-y0)*.18,y1-10,fl,.14,{upper:1,lines:1,w:w*.6});
  }else if(s.series===9){                 // pulp
    const [,acc,ink]=s.pal;fibers(x,w,h,r,1);x.save();x.beginPath();x.rect(0,0,w,h*.13);x.clip();x.fillStyle=acc;for(let i=-h;i<w+h;i+=18){x.beginPath();x.moveTo(i,0);x.lineTo(i+9,0);x.lineTo(i+9+h*.13,h*.13);x.lineTo(i+h*.13,h*.13);x.fill()}x.restore();
    x.fillStyle=ink;x.fillRect(0,h*.13,w,3);
    const cy=h*.2,R=w*.3;x.fillStyle=acc;x.beginPath();for(let i=0;i<24;i++){const a=i/24*Math.PI*2,rr=i%2?R*.78:R;x.lineTo(w/2+Math.cos(a)*rr,cy+Math.sin(a)*rr)}x.closePath();x.fill();
    x.fillStyle=s.bg;x.textAlign='center';x.textBaseline='middle';setF(x,'600 X Oswald,sans-serif',R*.62,0);x.fillText(String(s.no),w/2,cy+1);
    const pf=TF([FONT.cond[0],FONT.cond[1],FONT.display[1]][ff]);
    if(!(fat&&htext(x,T,pf,w/2,Math.max(h*.29,cy+R+10),h*.8,w*.86,ink,{upper:1,max:w*.34,top:1})))V(T,pf,w*.48,Math.max(h*.28,cy+R+8),h*.82,ink,.02,{upper:1});
    x.fillStyle=ink;x.fillRect(0,h*.85,w,h*.15);
    if(A)V(A,'500 X Oswald,sans-serif',w*.22,h*.86,h*.94,acc,.1,{upper:1,lines:1});
    imprint(x,s.imprint,w/2,h*.97,w*.06,acc);
  }else if(s.series===10){                // illustrated: a picture on the spine
    const [sky,far,near,acc,light,band,ink]=s.pal,ih=h*(s.layout===1?.5:.6);
    picture(x,s.scn,0,0,w,ih,[sky,far,near,acc,light],s.seed);
    x.fillStyle=band;x.fillRect(0,ih,w,h-ih);fibers(x,w,h,r,band<'#8'?0:1);x.fillStyle=acc;x.fillRect(0,ih,w,3);
    x.strokeStyle=ink;x.globalAlpha=.5;x.lineWidth=1;x.strokeRect(5,5,w-10,h-10);x.globalAlpha=1;
    const f=TF([FONT.geo[0],FONT.display[2],FONT.serifItal[1]][ff]);
    if(!(fat&&htext(x,T,f,w/2,ih+h*.03,h*.84,w*.8,ink,{upper:ff===0,track:ff===0?.08:0,max:w*.28,top:1})))V(T,f,w*.38,ih+h*.03,A?h*.86:h*.95,ink,ff===0?.1:0,{upper:ff===0});
    if(A)V(A,'500 X Inter,sans-serif',w*.19,h*.875,h*.955,ink,.02,{lines:1});
  }else if(s.series===11){                // leather: raised bands, blind tooling, gilt
    pebble(x,w,h,r);const B=[.06,.2,.62,.76,.9];
    x.strokeStyle='rgba(0,0,0,.35)';x.lineWidth=1.5;for(let i=0;i<B.length-1;i++)x.strokeRect(w*.12,h*B[i]+8,w*.76,h*(B[i+1]-B[i])-16);
    if(s.label){x.fillStyle=pick(r,['#7a1f2b','#1d4436','#1b2a4a','#2c2c30']);x.fillRect(w*.1,h*.2+6,w*.8,h*.42-12)}
    foil((k,f,bg)=>{k.fillStyle=k.strokeStyle=f;k.lineWidth=1;
      B.forEach(y=>{k.fillRect(w*.06,h*y-8,w*.88,1.2);k.fillRect(w*.06,h*y+7,w*.88,1.2)});
      motif(k,s.motif,w/2,h*.13,w*.16,f,s.label?'#000':bg);motif(k,5,w/2,h*.69,w*.14,f,bg);
      vtext(k,T,TF(FONT.serifCaps[(ff+1)%3]),w*.34,w/2,h*.21,h*.61,f,.08,{upper:1,w:w*.7});
      if(A)vtext(k,surname(A),FONT.serifCaps[(ff+1)%3],w*.2,w/2,h*.77,h*.89,f,.12,{upper:1,lines:1,w:w*.66});
      for(let i=0;i<3;i++)k.fillRect(w*.3+i*w*.17,h*.95,w*.06,2);
    });
    B.forEach(y=>ridge(x,w,h*y,7));
  }else{                                  // woodcut: carved black ink on cream, one red block
    const ink='#221e1b',ih=h*.55;fibers(x,w,h,r,1);
    picture(x,s.scn,w*.08,h*.04,w*.84,ih,[s.bg,ink,ink,ink,s.bg],s.seed);
    x.save();x.beginPath();x.rect(w*.08,h*.04,w*.84,ih);x.clip();x.strokeStyle=s.bg;x.globalAlpha=.55;x.lineWidth=1.2;
    for(let y=h*.04;y<h*.04+ih;y+=5){x.beginPath();for(let i=0;i<=w;i+=4)x.lineTo(i,y+Math.sin(i*.12+y*.05)*1.4);x.stroke()}x.restore();
    x.strokeStyle=ink;x.lineWidth=2.5;x.strokeRect(w*.08,h*.04,w*.84,ih);
    x.fillStyle=s.red;x.fillRect(w*.08,h*.04+ih+8,w*.84,h*.95-(h*.04+ih+8));
    const f=TF([FONT.display[1],FONT.display[2],FONT.cond[1]][ff]);
    if(!(fat&&htext(x,T,f,w/2,h*.04+ih+14,h*.86,w*.74,'#f6ecd8',{upper:ff===2,max:w*.3,top:1})))V(T,f,w*.36,h*.04+ih+14,A?h*.86:h*.93,'#f6ecd8',.02,{upper:ff===2,w:w*.7});
    if(A)V(A,'500 X Inter,sans-serif',w*.17,h*.87,h*.94,'#f6ecd8',.04,{lines:1,w:w*.7});
  }
  if(s.finish==='cloth'){linen(x,w,h);weave(x,w,h)}else if(s.finish==='paper')fibers(x,w,h,r,1);else if(s.finish==='leather')pebble(x,w,h,r);
  if(s.finish!=='clean')grain(x,w,h,s.series===2?26:s.series===6?10:14);
  if(s.wear){const k=s.wear;x.save();                         // a well-loved copy: sun-faded, scuffed at head and tail
    const f=x.createLinearGradient(0,0,0,h);f.addColorStop(0,`rgba(255,248,230,${.16*k})`);f.addColorStop(.35,'rgba(255,248,230,0)');x.fillStyle=f;x.fillRect(0,0,w,h);
    x.strokeStyle=`rgba(255,250,235,${.28*k})`;x.lineWidth=1;for(let i=0;i<14*k;i++){const y=r()<.5?r()*h*.07:h-r()*h*.07,x0=r()*w;x.beginPath();x.moveTo(x0,y);x.lineTo(x0+(r()-.5)*w*.4,y+(r()-.5)*6);x.stroke()}
    x.fillStyle=`rgba(255,250,235,${.12*k})`;x.fillRect(0,0,w,3);x.fillRect(0,h-3,w,3);x.restore()}
  const g=x.createLinearGradient(0,0,w,0);g.addColorStop(0,'rgba(0,0,0,.3)');g.addColorStop(.2,'rgba(255,255,255,.06)');g.addColorStop(.5,'rgba(255,255,255,0)');g.addColorStop(.85,'rgba(0,0,0,.06)');g.addColorStop(1,'rgba(0,0,0,.32)');
  x.fillStyle=g;x.fillRect(0,0,w,h);
  const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=8;
  return{tex,mask:mask?new THREE.CanvasTexture(mask):null};
}
function canvasTex(w,h,draw,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);if(srgb)t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t}


/* ---------- scene ---------- */
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-hidden','true');
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.1,100);
const controls=new THREE.OrbitControls(camera,renderer.domElement);
Object.assign(controls,{enablePan:false,enableDamping:true,dampingFactor:.07,minAzimuthAngle:-.55,maxAzimuthAngle:.55,minPolarAngle:Math.PI/2-.4,maxPolarAngle:Math.PI/2+.3,rotateSpeed:.45});
const envTex=canvasTex(512,256,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#d9dad6');g.addColorStop(.5,'#8e8b85');g.addColorStop(1,'#26231f');x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle='#ecebe6';x.fillRect(w*.58,h*.2,w*.1,h*.3)});
envTex.mapping=THREE.EquirectangularReflectionMapping;
const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromEquirectangular(envTex).texture;envTex.dispose();pm.dispose();
scene.add(new THREE.HemisphereLight(0xeef0ee,0x2a2420,.32));
const fillL=new THREE.DirectionalLight(0xdfe6f0,.28);fillL.position.set(6,2,6);scene.add(fillL);
const sun=new THREE.DirectionalLight(0xfff0de,1.45);sun.position.set(-4,9,6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0005;sun.shadow.normalBias=.02;scene.add(sun,sun.target);
const grainTex=(base,dark,light,n,vertical)=>canvasTex(vertical?256:1024,vertical?1024:256,(x,w,h)=>{x.fillStyle=base;x.fillRect(0,0,w,h);const r=rng(7);
  if(vertical){x.translate(w,0);x.rotate(Math.PI/2);[w,h]=[h,w]}
  for(let i=0;i<n;i++){x.strokeStyle=`rgba(${r()<.6?dark:light},${.1+r()*.25})`;x.lineWidth=.6+r()*2.2;x.beginPath();const y=r()*h,a=1+r()*5,f=60+r()*90;for(let p=0;p<=w;p+=8)x.lineTo(p,y+Math.sin(p/f+i)*a+Math.sin(p/23+i*3)*.6);x.stroke()}
  for(let i=0;i<5;i++){const cx=r()*w,cy=r()*h;x.strokeStyle=`rgba(${dark},.25)`;for(let k=1;k<6;k++){x.beginPath();x.ellipse(cx,cy,k*7,k*2.2,0,0,7);x.stroke()}}});
const oakTex=grainTex('#4a3a30','34,25,20','112,92,76',170);
const oak=new THREE.MeshStandardMaterial({map:oakTex,bumpMap:oakTex,bumpScale:.0025,roughness:.74,envMapIntensity:.3});
const backTex=grainTex('#2c231e','18,13,10','74,60,50',220,true);
const paint=new THREE.MeshStandardMaterial({map:backTex,bumpMap:backTex,bumpScale:.002,roughness:.9,envMapIntensity:.18});
// soft contact shadow where shelf meets back and sides, so each cubby has depth
const aoTex=canvasTex(8,256,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'rgba(0,0,0,.62)');g.addColorStop(.45,'rgba(0,0,0,.18)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h)},false);
const aoMat=new THREE.MeshBasicMaterial({map:aoTex,transparent:true,depthWrite:false,toneMapped:false});
const pagesMat=new THREE.MeshStandardMaterial({roughness:.97,envMapIntensity:.2,map:canvasTex(64,64,(x,w,h)=>{x.fillStyle='#efe6d0';x.fillRect(0,0,w,h);for(let i=0;i<w;i+=2){x.fillStyle=`rgba(120,100,70,${.08+Math.random()*.14})`;x.fillRect(i,0,1,h)}})});
const brass=new THREE.MeshStandardMaterial({color:0xb89a5a,metalness:1,roughness:.48});
const leafMat=new THREE.MeshStandardMaterial({color:0x4c6b3c,roughness:.7,side:THREE.DoubleSide});
const Box=THREE.RoundedBoxGeometry?(w,h,d,r)=>new THREE.RoundedBoxGeometry(w,h,d,2,r):(w,h,d)=>new THREE.BoxGeometry(w,h,d);


let group=null,meshes=[],hovered=null,selMesh=null,view=null,plates=[],lifted=false;
const ROW=1.52,DEPTH=1.04,GAP=.012;
function dispose(o){o.traverse(n=>{if(n.geometry)n.geometry.dispose();(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>{if(m&&m.userData.own){m.map&&m.map.dispose();m.metalnessMap&&m.metalnessMap.dispose();m.dispose()}})})}
const skinMat=c=>{const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;const m=new THREE.MeshStandardMaterial({map:t,roughness:.7,envMapIntensity:.25});m.userData.own=true;return m};
// a book with a printed cover of its own: the spine faces out, the front is to its right
function skinMesh(s){
  const m=new THREE.Mesh(Box(s.t,s.h,s.d,Math.min(.008,s.t*.1)),[skinMat(s.skin.front),skinMat(s.skin.back),pagesMat,pagesMat,skinMat(s.skin.spine),pagesMat]);
  m.castShadow=m.receiveShadow=true;return m;
}
function bookMesh(it){
  if(it.s.skin)return skinMesh(it.s);
  const s=it.s,{tex,mask}=drawSpine(s);
  const spine=new THREE.MeshStandardMaterial({map:tex,bumpMap:tex,bumpScale:.0008,roughness:mask?.62:.88,metalness:mask?1:0,metalnessMap:mask,envMapIntensity:mask?.9:.28});spine.userData.own=true;
  const cover=new THREE.MeshStandardMaterial({color:new THREE.Color(s.coverCol).convertSRGBToLinear(),roughness:.9,envMapIntensity:.22});cover.userData.own=true;
  const m=new THREE.Mesh(Box(s.t,s.h,s.d,Math.min(.026,s.t*.22)),[cover,cover,pagesMat,pagesMat,spine,cover]);
  m.castShadow=m.receiveShadow=true;
  return m;
}
function vase(x,y,r){
  const g=new THREE.Group(),col=pick(r,['#c8553d','#e9e1d1','#2f4858','#d9a441']);
  const prof=[[0,0],[.1,0],[.13,.05],[.15,.16],[.12,.28],[.06,.36],[.055,.42],[.07,.45]].map(([a,b])=>new THREE.Vector2(a,b));
  const v=new THREE.Mesh(new THREE.LatheGeometry(prof,40),new THREE.MeshStandardMaterial({color:new THREE.Color(col).convertSRGBToLinear(),roughness:.4,envMapIntensity:.9}));v.material.userData.own=true;v.castShadow=v.receiveShadow=true;g.add(v);
  for(let i=0;i<3;i++){const st=new THREE.Group(),len=.45+r()*.3;st.position.y=.42;st.rotation.z=(i-1)*.35+(r()-.5)*.2;st.rotation.y=r()*3;
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(.004,.006,len,5),leafMat);stem.position.y=len/2;st.add(stem);
    for(let k=1;k<6;k++){const lf=new THREE.Mesh(new THREE.SphereGeometry(.05,10,6),leafMat);lf.scale.set(1,.18,.5);lf.position.set((k%2?1:-1)*.04,len*k/6,0);lf.rotation.z=(k%2?-1:1)*.5;lf.castShadow=true;st.add(lf)}
    g.add(st)}
  g.position.set(x,y,.05);return g;
}
function bookend(x,y){const g=new THREE.Group(),a=new THREE.Mesh(new THREE.BoxGeometry(.018,.62,.42),brass),b=new THREE.Mesh(new THREE.BoxGeometry(.14,.016,.42),brass);a.position.y=.31;b.position.y=.008;a.castShadow=b.castShadow=true;g.add(a,b);g.position.set(x,y,DEPTH/2-.3);return g}
function toEnts(items){const ents=[];for(let i=0;i<items.length;i++){const it=items[i],r=rng(it.s.seed+3);
  if(r()<.1&&i+1<items.length){const st=items.slice(i,i+(r()<.5?2:3)),wd=Math.max(...st.map(q=>q.s.h)),ht=st.reduce((a,q)=>a+q.s.t,0);if(ht<.95){ents.push({stack:st.sort((p,q)=>q.s.h-p.s.h),w:wd+.05});i+=st.length-1;continue}}
  ents.push({book:it,w:it.s.t+GAP})}return ents}
function build(){
  if(group){scene.remove(group);dispose(group)}
  group=new THREE.Group();scene.add(group);meshes=[];hovered=null;selMesh=null;
  // one continuous run of books; groups meet at a brass bookend and get a label on the shelf edge
  const seq=[];cur.forEach((g,gi)=>{const ents=toEnts(g.items);if(!ents.length)return;if(seq.length)seq.push({end:true,w:.2});if(g.label)ents[0].label={text:g.label,count:g.items.length};seq.push(...ents)});
  // a vase with a sprig every few feet of books
  {const n=Math.max(1,Math.round(seq.reduce((a,e)=>a+e.w,0)/6)),tot=seq.length;for(let k=n;k>=1;k--)seq.splice(Math.round(tot*k/(n+1)),0,{vase:true,w:.58})}
  const Wt=seq.reduce((a,e)=>a+e.w,0),asp=(stage.clientWidth||1200)/(stage.clientHeight||800);
  const rows0=Math.max(1,Math.round(Math.sqrt(Wt/(.94*ROW*asp)))),WC=Math.min(14,Math.max(3.4,Wt/rows0/.94+.3)),inner=WC-.3;
  const out=[[]];let acc=0,ra=0;const target=Wt/rows0;
  seq.forEach(e=>{if(out[out.length-1].length&&(ra+e.w>inner||acc+e.w/2>target*out.length)){out.push([]);ra=0}out[out.length-1].push(e);acc+=e.w;ra+=e.w});
  out.forEach(r=>{while(r.length&&r[0].end)r.shift();while(r.length&&r[r.length-1].end)r.pop()});
  const rows=out.length,H=rows*ROW,top=ROW,labels=[];
  for(let k=0;k<=rows;k++){const m=new THREE.Mesh(Box(WC+.24,.07,DEPTH,.012),oak);m.position.set(0,top-k*ROW-.035,0);m.castShadow=m.receiveShadow=true;group.add(m)}
  [-1,1].forEach(sx=>{const m=new THREE.Mesh(Box(.12,H+.07,DEPTH,.012),oak);m.position.set(sx*(WC/2+.06),top-H/2-.035,0);m.castShadow=m.receiveShadow=true;group.add(m)});
  const back=new THREE.Mesh(new THREE.PlaneGeometry(WC,H),paint);back.position.set(0,top-H/2,-DEPTH/2+.01);back.receiveShadow=true;group.add(back);
  const ao=(w,h,x,y,z,rx,ry,rz)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),aoMat);m.position.set(x,y,z);m.rotation.set(rx||0,ry||0,rz||0);m.renderOrder=1;group.add(m)};
  for(let k=0;k<rows;k++){const ceil=top-k*ROW-.07,floor=top-(k+1)*ROW;
    ao(WC,.5,0,ceil-.25,-DEPTH/2+.015);                                   // under the shelf above
    ao(WC,.22,0,floor+.11,-DEPTH/2+.015,0,0,Math.PI);                     // where the back meets the floor
    ao(WC,.4,0,floor+.002,-DEPTH/2+.2,-Math.PI/2,0,Math.PI);              // along the back of the floor
    [-1,1].forEach(sx=>ao(ROW-.07,.32,sx*(WC/2-.16),floor+(ROW-.07)/2,-DEPTH/2+.016,0,0,sx*Math.PI/2))}
  out.forEach((row,k)=>{
    const base=-k*ROW,r=rng(k*977+13);let px=-WC/2+.15,last=null;
    const used=row.reduce((a,e)=>a+e.w,0);let left=inner-used;
    if(left>.75&&r()<.5&&row.length){group.add(vase(px+.25,base,r));px+=.5;left-=.5}
    row.forEach(e=>{
      if(e.label)labels.push({x:px,y:base,...e.label});
      if(e.book){const s=e.book.s,m=bookMesh(e.book),jr=rng(s.seed+11),z=DEPTH/2-s.d/2-.04-jr()*jr()*.08;m.position.set(px+s.t/2,base+s.h/2,z);m.rotation.z=(jr()-.5)*.012;m.userData={book:e.book.b,z,y:m.position.y};group.add(m);meshes.push(m);last={m,s,left:px};px+=e.w}
      else if(e.stack){let y=base;e.stack.forEach(q=>{const s=q.s,m=bookMesh(q),z=DEPTH/2-s.d/2-.04;m.rotation.z=Math.PI/2;m.position.set(px+e.w/2+(r()-.5)*.05,y+s.t/2,z);m.userData={book:q.b,z,y:m.position.y};meshes.push(m);y+=s.t;group.add(m)});px+=e.w;last=null}
      else if(e.vase){group.add(vase(px+e.w/2,base,r));px+=e.w;last=null}
      else{group.add(bookend(px+.1,base));px+=e.w;last=null}
    });
    let room=WC/2-.15-px;
    if(last&&room>.2){const th=Math.min(.2,Math.asin(Math.min(.9,(room-.02)/last.s.h))),{m,s}=last;m.rotation.z=th;m.position.x=last.left+s.t/2*Math.cos(th)+s.h/2*Math.sin(th)+.004;m.position.y=base+s.t/2*Math.sin(th)+s.h/2*Math.cos(th);m.userData.y=m.position.y;px=last.left+s.h*Math.sin(th)+s.t*Math.cos(th)+.02;room=WC/2-.15-px}
    let n=0;while(room>.62&&n<2){group.add(vase(px+Math.min(room/2,.3+r()*.2),base,r));px+=.6;room-=.6;n++}
  });
  const pl=platesEl;pl.textContent='';
  plates=labels.map(l=>{const el=document.createElement('div');el.className='plate';el.append(l.text);const c=document.createElement('small');c.textContent=String(l.count);el.append(c);pl.append(el);
    return{el,p:new THREE.Vector3(Math.max(l.x,-WC/2+.12)+.02,l.y-.035,DEPTH/2+.005)}});
  view={cy:top-H/2,H:Math.max(H+.14,3.2),W:Math.max(WC+.36,4.4)};fit();
  lastAsp=asp;
}
let lastAsp=0;
function fit(){
  const w=stage.clientWidth,h=stage.clientHeight;if(!w||!view)return;
  renderer.setSize(w,h,false);camera.aspect=w/h;
  const t=Math.tan(camera.fov*Math.PI/360),d=Math.max(view.H/2/t,view.W/2/(t*camera.aspect))*1.02+DEPTH/2;
  camera.position.set(0,view.cy+.1,d);controls.target.set(0,view.cy,0);
  controls.minDistance=Math.min(2.2,d*.3);controls.maxDistance=d*1.001;camera.updateProjectionMatrix();controls.update();
  home={target:controls.target.clone(),dist:d};
  sun.target.position.set(0,view.cy,0);const sc=sun.shadow.camera,e=Math.max(view.W,view.H)*.7;Object.assign(sc,{left:-e,right:e,top:e,bottom:-e,near:.5,far:40});sc.updateProjectionMatrix();
}
// zoom in toward the cursor; zoom out drifts back to the centred view
let home=null;const zRay=new THREE.Raycaster(),zPlane=new THREE.Plane(new THREE.Vector3(0,0,1),-DEPTH/2*.8),zP=new THREE.Vector3(),zN=new THREE.Vector2();
stage.addEventListener('wheel',e=>{
  if(!home||!e.target.closest||e.target!==renderer.domElement)return;
  e.preventDefault();e.stopPropagation();
  const t=controls.target,cur=camera.position.distanceTo(t),minD=controls.minDistance,f=Math.pow(1.0018,Math.max(-120,Math.min(120,e.deltaY)));
  if(e.deltaY<0){
    const nd=Math.max(minD,cur*f);if(nd>=cur-1e-4)return;
    const r=renderer.domElement.getBoundingClientRect();zN.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);zRay.setFromCamera(zN,camera);
    if(!zRay.ray.intersectPlane(zPlane,zP))return;
    zP.x=Math.max(-view.W/2,Math.min(view.W/2,zP.x));zP.y=Math.max(view.cy-view.H/2,Math.min(view.cy+view.H/2,zP.y));
    const k=1-nd/cur;camera.position.lerp(zP,k);t.lerp(zP,k);
  }else{
    const nd=Math.min(home.dist,cur*f),a=cur>=home.dist-1e-3?1:(nd-cur)/(home.dist-cur);
    const dir=camera.position.clone().sub(t).normalize();t.lerp(home.target,Math.min(1,a));camera.position.copy(t).addScaledVector(dir,nd);
  }
  controls.update();
},{passive:false,capture:true});
let rt=0;const ro=new ResizeObserver(()=>{fit();clearTimeout(rt);rt=setTimeout(()=>{const a=stage.clientWidth/stage.clientHeight;if(view&&Math.abs(a-lastAsp)/lastAsp>.15){build();select(selPath)}},250)});ro.observe(stage);


/* ---------- picking books on the shelf ---------- */
const ray=new THREE.Raycaster(),ptr=new THREE.Vector2(),cv=renderer.domElement;let down=null,tipFor=null;
function hit(e){const r=cv.getBoundingClientRect();ptr.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ptr,camera);const h=ray.intersectObjects(meshes,false)[0];return h?h.object:null}
cv.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||e.buttons)return;const m=hit(e);hovered=m;cv.style.cursor=m?'pointer':'grab';
  if(m){if(m!==tipFor){tipFor=m;fillTip(m)}placeTip(e);tip.classList.add('on')}else{tipFor=null;tip.classList.remove('on')}});
cv.addEventListener('pointerleave',()=>{hovered=null;tipFor=null;tip.classList.remove('on')});
// a little library card under the cursor: title, author, year and whether it is read
function fillTip(m){
  const b=m.userData.book,el=(t,c,txt)=>{const e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e};
  tip.textContent='';const meta=el('div','tm');tip.append(meta,el('b',null,b.name));
  const sub=[b.authors.join(', '),b.year].filter(Boolean).join(' · ');if(sub)tip.append(el('i',null,sub));
  meta.append(el('span','tc'+(b.read?' now':''),b.read?'Lest':'Ikke lest'));
  const extra=opts.meta&&opts.meta(b);if(extra)meta.append(el('span',null,extra));
  tip.append(el('div','th','Trykk for å åpne'));
}
function placeTip(e){const r=stage.getBoundingClientRect(),W=tip.offsetWidth,H=tip.offsetHeight;let x=e.clientX-r.left+18,y=e.clientY-r.top+18;
  if(x+W>r.width-8)x=e.clientX-r.left-W-14;if(y+H>r.height-8)y=e.clientY-r.top-H-14;tip.style.transform=`translate(${Math.max(8,x)}px,${Math.max(8,y)}px)`}
cv.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
cv.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;down=null;const m=hit(e);
  tipFor=null;tip.classList.remove('on');if(!m)return;
  selMesh=m;selPath=m.userData.book.path;opts.onOpen&&opts.onOpen(selPath)});
/* ---------- the D-pad and arrow keys: left and right walk along the shelf, up and down change shelf, Enter opens ---------- */
cv.tabIndex=0;cv.removeAttribute('aria-hidden');cv.setAttribute('role','application');cv.setAttribute('aria-label','Bokhylle: piltastene velger bok, Enter åpner');
const scr=m=>{const r=cv.getBoundingClientRect();m.getWorldPosition(pv3k);pv3k.project(camera);return{x:r.left+(pv3k.x+1)/2*r.width,y:r.top+(1-pv3k.y)/2*r.height}};const pv3k=new THREE.Vector3();
function keyTo(m){hovered=m;tipFor=m;fillTip(m);const p=scr(m);placeTip({clientX:p.x,clientY:p.y});tip.classList.add('on')}
cv.addEventListener('blur',()=>{hovered=null;tipFor=null;tip.classList.remove('on')});
cv.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||!meshes.length||stage.parentElement&&stage.parentElement.querySelector('.spread-ov'))return;
  const cur=hovered&&meshes.includes(hovered)?hovered:null,pts=meshes.map(m=>({m,p:scr(m)})),here=cur?scr(cur):null;
  let next=null;
  if(e.key==='Enter'){if(!cur)return;e.preventDefault();tipFor=null;tip.classList.remove('on');selMesh=cur;selPath=cur.userData.book.path;opts.onOpen&&opts.onOpen(selPath);return}
  if(!cur){if(!/^Arrow/.test(e.key))return;next=/Left|Up/.test(e.key)?meshes[meshes.length-1]:meshes[0]}
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const i=meshes.indexOf(cur)+(e.key==='ArrowRight'?1:-1);next=meshes[i]||null}
  else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    // the book nearest straight above or below, on another shelf
    const dn=e.key==='ArrowDown';let best=1e9;
    for(const q of pts){const dy=dn?q.p.y-here.y:here.y-q.p.y;if(dy<20)continue;const d=dy+Math.abs(q.p.x-here.x)*2;if(d<best){best=d;next=q.m}}
  }else return;
  if(next){e.preventDefault();keyTo(next)}
  // nothing more that way: the key goes on to the page, out of the shelf
});
function select(path){selPath=path||null;selMesh=selPath?meshes.find(m=>m.userData.book.path===selPath)||null:null}

/* ---------- loop: books slide forward when you point at them, the open one comes out ---------- */
const clock=new THREE.Clock(),pv3=new THREE.Vector3();
function tick(){
  if(!stage.isConnected){running=false;return}
  const k=reduce?1:Math.min(1,clock.getDelta()*8);
  meshes.forEach(m=>{const u=m.userData,sel=m===selMesh,hv=m===hovered&&!sel;
    // lifted: the book comes right out toward you and turns its cover to the room, before the page opens over it
    const up=sel&&lifted,tz=u.z+(up?1.6:sel?.55:hv?.16:0),ty=u.y+(up?.12:sel?.08:0),tr=up?-1.15:sel?-.35:0;
    m.position.z+=(tz-m.position.z)*k;m.position.y+=(ty-m.position.y)*k;m.rotation.y+=(tr-m.rotation.y)*k});
  controls.update();renderer.render(scene,camera);
  const w=stage.clientWidth,h=stage.clientHeight,sc=Math.min(1.15,Math.max(.75,h/760));
  let prev=null;plates.forEach(p=>{pv3.copy(p.p).project(camera);let x=(pv3.x+1)/2*w;const y=(1-pv3.y)/2*h;if(prev&&Math.abs(prev.y-y)<4&&x<prev.r+6)x=prev.r+6;if(!p.wd)p.wd=p.el.offsetWidth;p.el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%) scale(${sc})`;prev={y,r:x+p.wd*sc}});
  requestAnimationFrame(tick);
}

/* ---------- printed covers: found after the shelf is up, so nobody waits for the pictures ---------- */
const skins=new WeakMap();let round=0;
function lay(groups){
  cur=groups.map(g=>({label:g.label||null,items:g.books.map((b,i)=>{
    const d={title:b.name,author:b.authors[0]||'',pages:null,status:b.read?'read':'want',rating:0,review:'',cover:-1,v:0,col:-1,font:-1,motif:-1,scn:-1,finish:''};
    const s=spec(d),k=skins.get(b);return{b,i,s:k?Object.assign(s,k.size,{skin:k}):s}})}));
  build();
}
// books are drawn thicker here than they are, so the titles can be read; the heights are true to each other
const skinSize=(kind,pages)=>kind==='little'?{h:.92,t:.085}:{h:1.1,t:Math.min(.36,Math.max(.12,.07+(pages||280)/2400))};
async function findSkins(groups){
  if(!opts.skin)return;
  const mine=++round,ask=opts,all=groups.flatMap(g=>g.books).filter(b=>!skins.has(b)),first=all.filter(ask.likely),rest=all.filter(b=>!first.includes(b));
  for(const part of [first,rest]){
    for(const b of part){
      let k=null;try{k=await ask.skin(b,skinSize)}catch(e){/* drawn like the others */}
      if(k){k.size=skinSize(k.kind,k.pages);k.size.d=Math.min(.86,k.size.h*k.front.width/k.front.height)}
      skins.set(b,k);if(mine!==round||!stage.isConnected)return;
    }
    const on=new Map(cur.flatMap(g=>g.items).map(it=>[it.b.path,it.s.skin||null]));
    if(groups.some(g=>g.books.some(b=>(skins.get(b)||null)!==on.get(b.path)&&skins.has(b)))){lay(groups);select(selPath)}
  }
}

let sig='';
return {
  stage,
  pick(path,lift){select(path);lifted=!!(path&&lift);hovered=null;tipFor=null;tip.classList.remove('on')},
  show(holder,groups,o){
    opts=o||{};
    const key=JSON.stringify(groups.map(g=>[g.label,g.books.map(b=>[b.path,b.name,b.authors[0]||'',b.read])]));
    holder.append(stage);
    if(key!==sig||!view){
      sig=key;
      lay(groups);
    }else fit();
    select(opts.selected);
    if(!running){running=true;clock.getDelta();requestAnimationFrame(tick)}
    findSkins(groups);
  },
};
  }

  window.Shelf = {
    /** Takes a book out ([lift]: all the way, turned toward you), or puts it back with null. */
    pick(path, lift) { if (inst) inst.pick(path, lift); },
    /** Shows the shelf in [holder]. Returns a promise; on failure the caller shows another view. */
    mount(holder, groups, o) {
      const wait = document.createElement('div'); wait.className = 'shelfwait'; wait.textContent = 'Setter bøkene i hylla …';
      if (!inst) holder.append(wait);
      return load().then(() => {
        wait.remove();
        if (!inst) inst = create();
        inst.show(holder, groups, o);
      }).catch(e => { wait.textContent = 'Hylla kunne ikke vises på denne enheten.'; throw e; });
    },
  };
})();
