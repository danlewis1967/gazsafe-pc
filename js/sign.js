"use strict";
/* Signing on screen. A drawn signature is kept in the certificate as a short line of
   text ("ink:x,y x,y;x,y ...", one part for each stroke) and printed as real lines. */
const canSign=()=>navigator.maxTouchPoints>0||matchMedia('(any-pointer: coarse)').matches;
const isInk=v=>typeof v==='string'&&v.startsWith('ink:');
const sigCache=new WeakMap();
function sigNames(meta){
  let s=sigCache.get(meta);if(s)return s;
  s=new Set(meta.fields.filter(f=>f.x&&f.n.startsWith('sig')).map(f=>f.n));
  ((meta.guide&&meta.guide.finish_items)||[]).forEach(it=>{if(/by: signed$/i.test(it.label))s.add(it.n);});
  sigCache.set(meta,s);return s;
}
/* strokes, fitted into a box w by h with y running downwards */
function inkFit(v,w,h){
  const strokes=v.slice(4).split(';').map(s=>s.split(' ').map(p=>p.split(',').map(Number)).filter(p=>p.length===2&&p.every(Number.isFinite))).filter(s=>s.length);
  if(!strokes.length)return null;
  const all=strokes.flat(),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys),bw=Math.max(...xs)-x0,bh=Math.max(...ys)-y0;
  const pad=Math.min(w,h)*0.1,k=Math.min((w-2*pad)/Math.max(bw,60),(h-2*pad)/Math.max(bh,30));
  const ox=pad+Math.max(0,(w-2*pad-bw*k)/4),oy=(h-bh*k)/2;
  const f=n=>+n.toFixed(2);
  return strokes.map(s=>{const q=s.map(p=>[f(ox+(p[0]-x0)*k),f(oy+(p[1]-y0)*k)]);if(q.length===1)q.push([q[0][0]+0.3,q[0][1]]);
    return'M'+q[0].join(' ')+' L'+q.slice(1).map(p=>p.join(' ')).join(' ');}).join(' ');
}
function inkSvg(v,w,h){
  const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg'),path=document.createElementNS(NS,'path'),d=inkFit(v,w,h);
  svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('class','ink');svg.setAttribute('aria-label','Signature');
  if(d)path.setAttribute('d',d);
  for(const[k,x]of[['fill','none'],['stroke','#00005a'],['stroke-width',1.1],['stroke-linecap','round'],['stroke-linejoin','round']])path.setAttribute(k,x);
  svg.append(path);return svg;
}
function signPad(title,done){
  sheet(title,(sh,close)=>{
    const cv=el('canvas',{class:'signpad',width:1000,height:320,'aria-label':'Sign here'});
    const g=cv.getContext('2d');g.lineWidth=4;g.lineCap=g.lineJoin='round';g.strokeStyle='#00005a';
    let strokes=[],cur=null;
    const at=e=>{const r=cv.getBoundingClientRect();return[Math.round(Math.max(0,Math.min(1000,(e.clientX-r.left)/r.width*1000))),Math.round(Math.max(0,Math.min(320,(e.clientY-r.top)/r.height*320)))];};
    const use=btn('Use this signature','primary',()=>{close();done('ink:'+strokes.map(s=>s.map(p=>p.join(',')).join(' ')).join(';'));});
    use.disabled=true;
    cv.onpointerdown=e=>{e.preventDefault();cv.setPointerCapture(e.pointerId);cur=[at(e)];strokes.push(cur);use.disabled=false;g.beginPath();g.moveTo(...cur[0]);g.lineTo(cur[0][0]+0.1,cur[0][1]);g.stroke();};
    cv.onpointermove=e=>{if(!cur)return;const p=at(e),l=cur[cur.length-1];if(Math.abs(p[0]-l[0])+Math.abs(p[1]-l[1])<3)return;g.beginPath();g.moveTo(...l);g.lineTo(...p);g.stroke();cur.push(p);};
    cv.onpointerup=cv.onpointercancel=()=>{cur=null;};
    sh.append(el('p',{class:'muted',text:'Sign inside the box with your finger or pen.'}),cv,
      el('div',{class:'bar end'},btn('Wipe and try again','',()=>{strokes=[];cur=null;g.clearRect(0,0,1000,320);use.disabled=true;}),btn('Cancel','',close),use));
  },true);
}
