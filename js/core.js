"use strict";
/* GazSafe PC - core helpers and storage. All data stays in this browser and the folder you choose. */
const $=(s,r=document)=>r.querySelector(s);
/* Macs use the Command key where Windows uses Ctrl */
const IS_MAC=/Mac|iPhone|iPad/.test(navigator.platform||'');
const MOD=IS_MAC?'⌘':'Ctrl';
function el(tag,attrs,...kids){const e=document.createElement(tag);for(const k in(attrs||{})){if(attrs[k]==null)continue;if(k==='class')e.className=attrs[k];else if(k==='text')e.textContent=attrs[k];else e.setAttribute(k,attrs[k]);}for(const c of kids){if(c==null||c===false)continue;e.append(c.nodeType?c:document.createTextNode(c));}return e;}

/* line icons (our own constants, never user text) */
const ICONS={sync:'<path d="M20 11a8 8 0 0 0-14-5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14 5l2-2"/><path d="M20 21v-5h-5"/>',bell:'<path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/>',star:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.5 2.5 0 1 1 3.4 2.4c-.6.3-.9.7-.9 1.4v.4"/><path d="M12 17h.01"/>',dash:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
users:'<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 0 1 0 8M18 15c2.5.7 4 2.7 4 6"/>',
cert:'<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h5"/>',forms:'<rect x="8" y="3" width="13" height="15" rx="1"/><path d="M16 21H5a2 2 0 0 1-2-2V7"/>',
co:'<path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-7h6v7M3 21h18"/>',imp:'<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v4h16v-4"/>',
plus:'<path d="M12 5v14M5 12h14"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
renew:'<path d="M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6"/>',folder:'<path d="M3 6h6l2 3h10v11H3z"/>',
check:'<path d="m5 12 5 5 9-10"/>',back:'<path d="m15 5-7 7 7 7"/>',print:'<path d="M6 9V3h12v6M6 18H3v-8h18v8h-3M6 14h12v7H6z"/>',
zoom:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V3h6v4"/>',
edit:'<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',file:'<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>'};
function icon(n,s){const t=document.createElement('span');t.className='ic';t.innerHTML='<svg width="'+(s||18)+'" height="'+(s||18)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[n]+'</svg>';return t;}
function btn(text,cls,fn,ic){const b=el('button',{class:'btn '+(cls||''),type:'button'});if(ic)b.append(icon(ic,16));if(text)b.append(el('span',{text}));if(fn)b.onclick=fn;return b;}

let toastT;function toast(m,bad){const t=$('#toast');t.textContent=m;t.className='show'+(bad?' bad':'');clearTimeout(toastT);toastT=setTimeout(()=>t.className='',bad?6000:3000);}
const pad=(n,l)=>String(n).padStart(l,'0');
const isoLocal=d=>d.getFullYear()+'-'+pad(d.getMonth()+1,2)+'-'+pad(d.getDate(),2);
const today=()=>isoLocal(new Date());
const fmtD=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');return m?m[3]+'/'+m[2]+'/'+m[1]:'';};
/* a certificate's date as shown in lists: nothing is claimed until a date is on the form */
const certDate=c=>c.undated?'Not dated':fmtD(c.date);
const parseD=t=>{const m=/^\s*(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\s*$/.exec(t||'');if(!m)return'';let y=+m[3];if(y<100)y+=2000;const mo=+m[2],d=+m[1];if(mo<1||mo>12||d<1||d>31)return'';return y+'-'+pad(mo,2)+'-'+pad(d,2);};
function addMonths(iso,n){const[y,m,d]=iso.split('-').map(Number);const last=new Date(Date.UTC(y,m-1+n+1,0)).getUTCDate();const t=new Date(Date.UTC(y,m-1+n,Math.min(d,last)));return t.getUTCFullYear()+'-'+pad(t.getUTCMonth()+1,2)+'-'+pad(t.getUTCDate(),2);}
const fmtSize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB';
const oneLine=a=>(a||'').split('\n').map(x=>x.trim()).filter(Boolean).join(', ');
const ls={get(k){try{return localStorage.getItem('gzpc_'+k);}catch(e){return null;}},set(k,v){try{localStorage.setItem('gzpc_'+k,v);}catch(e){}},del(k){try{localStorage.removeItem('gzpc_'+k);}catch(e){}}};
function loadScript(src){return new Promise((res,rej)=>{if(document.querySelector('script[data-src="'+src+'"]'))return res();const s=el('script',{src,'data-src':src});s.onload=res;s.onerror=()=>{s.remove();rej(new Error('Could not load '+src));};document.head.append(s);});}

/* ---------- storage (IndexedDB). Its own name, so it never touches other apps' data ---------- */
const dbp=new Promise((res,rej)=>{const r=indexedDB.open('gazsafe-pc',2);
  r.onupgradeneeded=()=>{const d=r.result,have=n=>d.objectStoreNames.contains(n);for(const s of['customers','users','forms','certs','photos'])if(!have(s))d.createObjectStore(s,{keyPath:'id',autoIncrement:true});if(!have('company'))d.createObjectStore('company',{keyPath:'id'});if(!have('kv'))d.createObjectStore('kv');};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const rq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
/* resolves only when the change is really written */
async function tx(store,fn){const d=await dbp;return new Promise((res,rej)=>{const t=d.transaction(store,'readwrite');const r=fn(t.objectStore(store));t.oncomplete=()=>res(r&&r.result);t.onerror=t.onabort=()=>rej(t.error);});}
const getAll=async s=>rq((await dbp).transaction(s).objectStore(s).getAll());
const changed=()=>{if(window.onDataChange)window.onDataChange();};
const put=async(s,o)=>{const r=await tx(s,st=>st.put(o));changed();return r;};
const del=async(s,k)=>{await tx(s,st=>st.delete(k));changed();};
const clearStore=async s=>{await tx(s,st=>st.clear());changed();};
const bulkPut=async(s,a)=>{await tx(s,st=>{a.forEach(o=>st.put(o));});changed();};
const kvGet=async k=>rq((await dbp).transaction('kv').objectStore('kv').get(k));
const kvSet=async(k,v)=>tx('kv',st=>st.put(v,k));

let customers=[],users=[],company=null,forms=[],certs=[];
const RECORD_ONLY='GazSafe only records the engineer\u2019s decisions. It is not a testing device or an advice system. The engineer is responsible for every reading, result and certificate.';
const CUST_FIELDS=['name','company','contact_name','address','postcode','phone','email','job_name','job_address','job_postcode','job_phone','landlord_agent','account_ref','notes','last_issue'];
const emptyCo=()=>({id:1,company_name:'',address:'',postcode:'',phone:'',email:'',website:'',gas_safe_reg_no:'',scheme_reg_no:'',logo:null,logo_mime:'',show_logo:1,show_name:1});
const byName=(a,b)=>(a.name||'').localeCompare(b.name||'',undefined,{sensitivity:'base'});
async function loadAll(){
  customers=(await getAll('customers')).sort(byName);
  users=await getAll('users');users.sort((a,b)=>((b.is_default||0)-(a.is_default||0))||(a.full_name||'').localeCompare(b.full_name||''));
  company=(await getAll('company'))[0]||emptyCo();
  forms=(await getAll('forms')).sort(byName);
  certs=(await getAll('certs')).sort((a,b)=>(b.updated||'').localeCompare(a.updated||''));
  if(typeof loadPhotos==='function')await loadPhotos();
}
let metaCache=null;
async function getMeta(){if(metaCache)return metaCache;const r=await fetch('forms/forms-meta.json');if(!r.ok)throw new Error('Could not load the form layouts');metaCache=await r.json();
  /* the "Landlord / agent" box is remembered for each customer, like their other details */
  Object.values(metaCache).forEach(m=>((m.guide&&m.guide.people_extra)||[]).forEach(it=>{if(it.label==='Landlord / agent'&&m.auto.cus)m.auto.cus.ll=it.n;}));
  /* the order Quick entry asks for things, form by form */
  try{const f=await fetch('forms/flow.json');if(f.ok){const flow=await f.json();Object.entries(metaCache).forEach(([k,m])=>{m.flow=flow[k];});}}catch(e){console.warn('order',e);}
  Object.entries(metaCache).forEach(([k,m])=>widenNumberBoxes(k,m));
  return metaCache;}
/* The certificate number is longer than the box printed on the blank forms. The box is made wider to the left:
   the printed "Record no." is covered and written again further over. */
function widenNumberBoxes(file,m){
  const names=[m.auto.cert,...(m.auto.cert2||[])].filter(Boolean);
  m.fields.forEach(f=>{
    if(!names.includes(f.n)||f.cover)return;
    const[x,y,w,h]=f.r,narrow=file==='ND-Gas-Testing-Purging-Template.pdf'; /* the title and your logo leave less room here */
    const nx=narrow?186:x+w-140,nw=narrow?106:140,size=file==='Gas-Safety-Record-Template.pdf'?7:6.6;
    const labelX=nx-3-size*5.1;
    f.cover=[labelX-2,y-1,x+w-labelX+3,h+2];f.label={x:labelX,size};f.r=[nx,y,nw,h];
  });
}
const FORM_REV=4;/* raise this whenever a built-in blank form changes, so stored copies are replaced */
async function seedForms(){
  const idx=await(await fetch('forms/index.json')).json();let added=0,changed=0;
  for(const f of idx){
    const had=forms.find(x=>x.file===f.file);if(had&&had.rev===FORM_REV)continue;
    try{
      const r=await fetch('forms/'+f.file);if(!r.ok)continue;
      await put('forms',{...(had||{name:f.name,file:f.file,added:today()}),bytes:new Uint8Array(await r.arrayBuffer()),rev:FORM_REV});
      if(had)changed++;else added++;
    }catch(e){console.warn('form',f.file,e);}
  }
  if(added||changed)await loadAll();return added;
}

/* ---------- dialogs ---------- */
function sheet(title,build,wide){
  const back=document.activeElement;
  const ov=el('div',{class:'overlay'}),sh=el('div',{class:'sheet'+(wide?' wide':''),role:'dialog','aria-modal':'true','aria-label':title});
  sh.append(el('h3',{text:title}));ov.append(sh);document.body.append(ov);
  const close=()=>{ov.remove();if(back&&back.isConnected)back.focus();if(ov._closed)ov._closed();};
  ov.addEventListener('mousedown',e=>{if(e.target===ov)close();});
  ov._close=close;
  ov.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.stopPropagation();close();}
    if(e.key==='Tab'){const f=[...sh.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(x=>!x.disabled&&x.offsetParent);if(!f.length)return;
      if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}}
  });
  build(sh,close);
  setTimeout(()=>{if(!ov.contains(document.activeElement)){const f=sh.querySelector('input,select,textarea,button');if(f)f.focus();}},30);
  return close;
}
function confirmX(msg,ok,danger){return new Promise(res=>{let done=false;const close=sheet('Please confirm',(sh,close)=>{
  sh.append(el('p',{text:msg}));
  sh.append(el('div',{class:'bar end'},btn('Cancel','',()=>close()),btn(ok||'OK',danger?'danger solid':'primary',()=>{done=true;close();})));
  sh.parentNode._closed=()=>res(done);
});});}
function pickFile(accept,multiple){return new Promise(res=>{const i=el('input',{type:'file',class:'filepick'});if(accept)i.accept=accept;if(multiple)i.multiple=true;i.onchange=()=>{res([...i.files]);i.remove();};i.oncancel=()=>{res([]);i.remove();};document.body.append(i);i.click();});}
/* a big logo picture is shrunk, so it can sync and the PDFs stay small */
async function shrinkLogo(bytes,mime){
  if(bytes.length<=300*1024)return{logo:bytes,mime};
  const img=await createImageBitmap(new Blob([bytes],{type:mime}));
  for(const side of[900,600,400]){
    const k=Math.min(1,side/Math.max(img.width,img.height)),cv=el('canvas',{width:Math.max(1,Math.round(img.width*k)),height:Math.max(1,Math.round(img.height*k))});
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
    const blob=await new Promise(r=>cv.toBlob(r,mime,0.9)),out=new Uint8Array(await blob.arrayBuffer());
    if(out.length<=900*1024||side===400)return{logo:out,mime};
  }
}
function download(blob,name){const url=URL.createObjectURL(blob);const a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
