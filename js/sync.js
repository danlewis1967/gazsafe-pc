"use strict";
/* Automatic sync between a tester's own devices (beta). The app still works fully with no signal. */
const SYNC_TYPES=['company','users','customers','certs','forms','prefs'];
const STORES={company:'company',users:'users',customers:'customers',certs:'certs',forms:'forms'};
const mapDb=new Promise((res,rej)=>{const r=indexedDB.open('gazsafe-sync',1);r.onupgradeneeded=()=>r.result.createObjectStore('map',{keyPath:'k'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
async function mapTx(fn){const d=await mapDb;return new Promise((res,rej)=>{const t=d.transaction('map','readwrite');const r=fn(t.objectStore('map'));t.oncomplete=()=>res(r&&r.result);t.onerror=t.onabort=()=>rej(t.error);});}
const mapAll=async()=>new Map((await mapTx(s=>s.getAll())).map(e=>[e.k,e]));
const mapPut=e=>mapTx(s=>s.put(e)),mapDel=k=>mapTx(s=>s.delete(k)),mapClear=()=>mapTx(s=>s.clear());
const newUid=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(x=>x.toString(16).padStart(2,'0')).join('');

/* the same record always turns into the same text, so a change can be spotted */
function stable(v){
  if(v instanceof Uint8Array)return'{"$b":"'+u8ToB64(v)+'"}';
  if(Array.isArray(v))return'['+v.map(x=>x===undefined?'null':stable(x)).join(',')+']';
  if(v&&typeof v==='object')return'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
  return JSON.stringify(v===undefined?null:v);
}
const unstable=t=>JSON.parse(t,(k,v)=>v&&typeof v==='object'&&typeof v.$b==='string'?b64ToU8(v.$b):v);
const REFS=[['customer_id','customers','_cref'],['engineer_id','users','_eref'],['renewed_from','certs','_rref']];
/* what is sent for a record: no local numbers, links to other records by their shared id */
function payload(type,rec,uidOf){
  const{id,...p}=rec;
  if(type==='certs')for(const[f,t,keep]of REFS){p[f]=(rec[f]!=null&&uidOf.get(t+':'+rec[f]))||rec[keep]||null;delete p[keep];}
  return stable(p);
}
const prefsRecord=()=>({fav:favForms()});
async function localOf(type){
  if(type==='prefs')return[{id:1,...prefsRecord()}];
  const a=await getAll(STORES[type]);
  return type==='forms'?a.filter(f=>!f.rev):a;   /* the built-in blanks come with the app */
}
async function localRecords(){const out={};for(const t of SYNC_TYPES)out[t]=await localOf(t);return out;}
const oneRecord=async(type,id)=>type==='prefs'?{id:1,...prefsRecord()}:rq((await dbp).transaction(STORES[type]).objectStore(STORES[type]).get(id));
const uidIndex=map=>{const m=new Map();map.forEach(e=>{if(e.lid!=null)m.set(e.type+':'+e.lid,e.uid);});return m;};

/* ---------- talking to the service ---------- */
async function api(path,body){
  const headers={'Content-Type':'application/json'};const t=ls.get('token');if(t)headers.Authorization='Bearer '+t;
  let r;try{r=await fetch(SYNC_URL+path,{method:'POST',headers,body:JSON.stringify(body)});}catch(e){const x=new Error('Cannot reach the sync service. Check your signal and try again.');x.offline=true;throw x;}
  const data=await r.json().catch(()=>({}));
  if(!r.ok){const x=new Error(data.error||'The sync service had a problem');x.status=r.status;throw x;}
  return data;
}
/* the password is scrambled on this device before it is sent */
async function derive(email,password){
  const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('gazsafe|'+email.trim().toLowerCase()),iterations:200000},key,256);
  return[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const deviceLabel=()=>{const u=navigator.userAgent;return(/iPhone/.test(u)?'iPhone':/iPad/.test(u)?'iPad':/Android/.test(u)?'Android':/Mac/.test(u)?'Mac':/Windows/.test(u)?'Windows PC':'Computer');};
const signedIn=()=>!!ls.get('token');
async function startSession(res,email){
  await mapClear();ls.set('token',res.token);ls.set('email',email);ls.set('since','0');ls.set('welcomed','1');ls.del('signedOut');ls.del('lastSync');
  settings.letter=res.letter;await saveSettings();logLine('sync','signed in');
}
async function syncForget(tell){
  if(tell&&signedIn())try{await api('/signout',{});}catch(e){}
  ['token','email','since','lastSync','syncOff','access'].forEach(k=>ls.del(k));await mapClear();setSyncStatus('');
}

/* ---------- one round of syncing ---------- */
let syncText='',syncBusy=false,syncTimer=null,syncAgain=false,needRender=false;
function setSyncStatus(t){syncText=t;document.querySelectorAll('[data-syncstatus]').forEach(e=>e.textContent=t);}
function scheduleSync(ms){if(!signedIn()||ls.get('syncOff'))return;clearTimeout(syncTimer);syncTimer=setTimeout(syncNow,ms==null?3000:ms);}
async function syncNow(){
  if(!signedIn()||ls.get('syncOff'))return;
  if(syncBusy){syncAgain=true;return;}
  if(!navigator.onLine){setSyncStatus('Offline: will sync later');return;}
  syncBusy=true;setSyncStatus('Syncing…');
  try{
    const run=async()=>{await saveCertNow();const applied=await pullAll();const refused=await pushAll();if(applied)await afterApply();if(refused)syncAgain=true;};
    if(navigator.locks)await navigator.locks.request('gazsafe-sync',run);else await run();
    ls.set('lastSync',new Date().toISOString());setSyncStatus('Synced '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+(tooBig?' (except one item that is too large: your logo or an added form)':''));
    flushLog();
  }catch(e){
    if(e.status===401){await syncForget();ls.set('signedOut','1');setSyncStatus('Signed out');render();}
    else if(e.status===402){setSyncStatus('Invite key needed');setAccess(false);}
    else if(e.offline)setSyncStatus('Offline: will sync later');
    else{setSyncStatus('Sync problem: '+e.message);console.error('sync',e);}
  }finally{syncBusy=false;if(syncAgain){syncAgain=false;scheduleSync(2000);}}
}
async function pullAll(){
  let since=+ls.get('since')||0;const latest=new Map();
  for(let page=0;page<500;page++){
    const r=await api('/sync',{since,changes:[],version:APP_VERSION});
    r.records.forEach(x=>latest.set(x.type+'|'+x.uid,x));since=r.since;if(!r.more)break;
  }
  if(!latest.size){ls.set('since',String(since));return false;}
  const map=await mapAll(),lists={};let applied=0,hold=null;
  const list=[...latest.values()].sort((a,b)=>SYNC_TYPES.indexOf(a.type)-SYNC_TYPES.indexOf(b.type)||a.seq-b.seq);
  for(const r of list){
    if(!SYNC_TYPES.includes(r.type))continue;
    /* the certificate on screen is left alone until you close it */
    const k=r.type+'|'+r.uid,e=map.get(k);if(e&&e.seq>=r.seq)continue;
    if(r.type==='certs'&&live&&e&&e.lid===live.cert.id){hold=hold==null?r.seq:Math.min(hold,r.seq);continue;}
    if(await applyOne(r,k,map,lists))applied++;
  }
  if(await relink(map))applied++;
  ls.set('since',String(hold==null?since:hold-1));
  return applied>0;
}
async function applyOne(r,k,map,lists){
  const type=r.type,uidOf=type==='certs'?uidIndex(map):null;let e=map.get(k);
  let mine=e&&e.lid!=null?await oneRecord(type,e.lid):null;
  if(!e){ /* first meeting: join up records both devices already had */
    const all=lists[type]||(lists[type]=await localOf(type));
    const taken=new Set([...map.values()].filter(x=>x.type===type).map(x=>x.lid));
    if(type==='company'||type==='prefs')mine=all[0]||null;
    else if(type==='customers'&&!r.deleted){const key=dupKey(unstable(r.data));mine=all.find(x=>!taken.has(x.id)&&dupKey(x)===key)||null;}
    else if(type==='certs'&&!r.deleted){const w=unstable(r.data),pool=all.filter(x=>!taken.has(x.id)&&x.form_file===w.form_file&&x.created===w.created);mine=pool.find(x=>x.cert_no===w.cert_no)||pool.find(x=>!x.cert_no||!w.cert_no)||null;}
    else if(type==='forms'&&!r.deleted){const n=unstable(r.data).name;mine=all.find(x=>!taken.has(x.id)&&x.name===n)||null;}
    else if(type==='users'&&!r.deleted){const n=(unstable(r.data).full_name||'').toLowerCase();mine=all.find(x=>!taken.has(x.id)&&(x.full_name||'').toLowerCase()===n)||null;}
    e={k,type,uid:r.uid,lid:mine?mine.id:null,seq:0,base:null};
  }
  const myText=mine?payload(type,mine,uidOf):null,iChanged=mine&&e.base!=null&&myText!==e.base;
  if(r.deleted){
    if(!mine){await mapDel(k);map.delete(k);return false;}
    if(type==='certs'&&isIssued(mine)){e.seq=r.seq;e.base=null;map.set(k,e);await mapPut(e);return false;} /* a completed certificate is never deleted: send it back */
    if(iChanged){e.seq=r.seq;e.base=null;map.set(k,e);await mapPut(e);return false;} /* an edit beats a deletion */
    if(STORES[type]&&type!=='company')await tx(STORES[type],s=>s.delete(mine.id));
    await mapDel(k);map.delete(k);return true;
  }
  if(!mine&&e.lid!=null&&e.base===r.data){e.seq=r.seq;map.set(k,e);await mapPut(e);return false;} /* deleted here, not yet sent */
  let text=r.data;
  if(type==='certs'&&mine&&myText!==r.data&&(isIssued(mine)||isIssued(JSON.parse(r.data)))){
    text=await mergeIssued(mine,myText,r.data,iChanged||e.base==null);
  }else if(mine&&myText!==r.data&&(e.base==null||iChanged)){
    const m=merge(e.base==null?null:JSON.parse(e.base),JSON.parse(myText),JSON.parse(r.data));
    text=stable(m.value);
    if(m.clash&&type==='certs'){ /* keep the other device's version too */
      const copy={...unstable(r.data),customer_id:mine.customer_id,engineer_id:mine.engineer_id,renewed_from:mine.renewed_from};
      if(copy.cert_no)copy.cert_no+=' (copy)';else copy.copy=true;await tx('certs',s=>s.add(copy));
      logLine('sync','two devices changed the same box: copy kept');toast('Both devices changed '+(mine.cert_no||'a certificate')+'. The other version is kept as "'+certLabel(copy)+'".',true);}
  }
  const rec=unstable(text);
  if(type==='prefs'){ls.set('fav',JSON.stringify(rec.fav||[]));e.lid=1;}
  else{
    if(type==='certs')for(const[f,t,keep]of REFS){const uid=rec[f];if(!uid){rec[f]=null;continue;}const target=map.get(t+'|'+uid);rec[f]=target&&target.lid!=null?target.lid:null;if(rec[f]==null)rec[keep]=uid;}
    if(type==='company')rec.id=1;else if(mine)rec.id=mine.id;
    const id=await tx(STORES[type],s=>s.put(rec));e.lid=rec.id!=null?rec.id:id;
  }
  e.seq=r.seq;e.base=r.data;map.set(k,e);await mapPut(e);
  return true;
}
/* Once either side has completed the certificate, its contents are never mixed with the other side's. */
async function mergeIssued(mine,myText,theirText,iChanged){
  const m=JSON.parse(myText),t=JSON.parse(theirText),mi=isIssued(m),ti=isIssued(t),rank=c=>({completed:1,amended:2,void:3}[c.status]||0);
  const addAs=async(rec,extra)=>{await tx('certs',s=>s.add({...rec,customer_id:mine.customer_id,engineer_id:mine.engineer_id,renewed_from:mine.renewed_from,...extra}));};
  const differs=stable(m.vals)!==stable(t.vals);
  if(mi&&ti&&m.cert_no!==t.cert_no){ /* completed on two devices: both numbers were given out, so keep both.
      The one already online keeps the shared place and this device's becomes a record of its own, on one device only. */
    await addAs(unstable(myText),{});toast('Completed on two devices: '+m.cert_no+' and '+t.cert_no+'. Void the one you did not give out.',true);return theirText;}
  if(mi&&ti){ /* the same certificate: the further along of the two wins, references are taken from either */
    const[win,lose]=rank(t)>=rank(m)?[t,m]:[m,t],out={...win};
    for(const k of['job_ref','scheme_ref','replaced_by','replaced_by_ref','warn'])if(!out[k]&&lose[k])out[k]=lose[k];
    return stable(out);}
  const done=mi?m:t,draft=mi?t:m,draftText=mi?theirText:myText;
  if(differs&&(mi||iChanged)){ /* keep what was typed on the other device, as a separate draft */
    const n=Object.keys(draft.vals||{}).filter(k=>(draft.vals||{})[k]!==(done.vals||{})[k]&&(draft.vals||{})[k]!=='DRAFT').length;
    if(n){const rec=unstable(draftText);await addAs(rec,{cert_no:'',copy:true,status:'draft',created:new Date().toISOString()});toast(done.cert_no+' was completed on one device while it was being changed on another. The changes are kept as a draft.',true);}
  }
  return mi?myText:theirText;
}
/* both devices changed the same record: keep each side's own changes */
function merge(base,mine,theirs){
  let clash=false;const same=(a,b)=>stable(a)===stable(b);
  const walk=(b,m,t,deep)=>{const out={};
    for(const k of new Set([...Object.keys(m),...Object.keys(t)])){
      const x=m[k],y=t[k];
      if(same(x,y))out[k]=x;
      else if(deep&&k==='vals'){out[k]=walk((b&&b.vals)||(b?{}:null),x||{},y||{},false);}
      else if(!b){   /* first meeting: gaps are filled from either side; a box filled differently is a clash */
        const blank=v=>v===''||v==null;
        if(blank(y))out[k]=x;else if(blank(x)||deep)out[k]=y;else{out[k]=x;clash=true;}}
      else if(same(x,b[k]))out[k]=y;
      else if(same(y,b[k]))out[k]=x;
      else{out[k]=x;if(!['updated','sig'].includes(k))clash=true;}
    }
    return out;};
  return{value:walk(base,mine,theirs,true),clash};
}
/* a certificate can arrive before the customer it belongs to */
async function relink(map){
  let n=0;
  for(const c of await getAll('certs')){let ch=false;
    for(const[f,t,keep]of REFS)if(c[keep]){const e=map.get(t+'|'+c[keep]);if(e&&e.lid!=null){c[f]=e.lid;delete c[keep];ch=true;}}
    if(ch){await tx('certs',s=>s.put(c));n++;}
  }
  return n>0;
}
let tooBig=false;   /* one item is larger than the service can hold */
async function pushAll(){
  const map=await mapAll(),local=await localRecords();tooBig=false;
  /* give every new record its shared id first, so links between records can be written */
  for(const type of SYNC_TYPES){
    const known=new Set([...map.values()].filter(e=>e.type===type).map(e=>e.lid));
    for(const rec of local[type]){
      if(known.has(rec.id))continue;
      if(type==='prefs'&&!rec.fav.length)continue;
      const uid=type==='company'||type==='prefs'?type:newUid(),e={k:type+'|'+uid,type,uid,lid:rec.id,seq:(map.get(type+'|'+uid)||{}).seq||0,base:null};
      map.set(e.k,e);await mapPut(e);
    }
  }
  const uidOf=uidIndex(map),changes=[],gone=[];
  const byLocal=new Map();SYNC_TYPES.forEach(t=>local[t].forEach(r=>byLocal.set(t+':'+r.id,r)));
  for(const e of map.values()){
    const rec=byLocal.get(e.type+':'+e.lid);
    if(!rec){if(e.type!=='company'&&e.type!=='prefs'){if(e.seq)gone.push(e);else await mapDel(e.k);}continue;}
    const text=payload(e.type,rec,uidOf);
    if(text===e.base)continue;
    if(text.length>1900000){tooBig=true;continue;}
    changes.push({type:e.type,uid:e.uid,base:e.seq,data:text});
  }
  /* guard against wiping the other device by accident */
  if(gone.length>10&&gone.length*2>map.size){
    const yes=await confirmX('This device is about to delete '+gone.length+' records from ALL your devices. Is that what you want?','Delete everywhere',true);
    if(!yes){for(const e of gone)await mapDel(e.k);ls.set('since','0');for(const e of(await mapAll()).values()){e.seq=0;await mapPut(e);}return true;}
  }
  gone.forEach(e=>changes.push({type:e.type,uid:e.uid,base:e.seq,deleted:true}));
  changes.sort((a,b)=>SYNC_TYPES.indexOf(a.type)-SYNC_TYPES.indexOf(b.type));
  let refused=false;
  while(changes.length){
    const batch=[];let size=0;
    while(changes.length&&batch.length<8&&(!batch.length||size+(changes[0].data||'').length<1500000)){const c=changes.shift();size+=(c.data||'').length;batch.push(c);}
    const r=await api('/sync',{changes:batch,pull:false,version:APP_VERSION});
    for(const s of r.saved){const k=s.type+'|'+s.uid,sent=batch.find(c=>c.type===s.type&&c.uid===s.uid),e=map.get(k);
      if(sent.deleted)await mapDel(k);else if(e){e.seq=s.seq;e.base=sent.data;await mapPut(e);}}
    if(r.refused.length)refused=true;
  }
  return refused;
}
async function afterApply(){
  await loadAll();changed();needRender=true;redrawIfSafe();
}
/* never redraw a screen while someone is typing on it */
function redrawIfSafe(){
  const a=document.activeElement,busy=document.querySelector('.overlay,.gate')||(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))||['cert','company','join','sync'].includes(route().page)||editing;
  if(needRender&&!busy){needRender=false;render();}
}
function initSync(){
  const was=window.onDataChange;window.onDataChange=()=>{if(was)was();scheduleSync();};
  window.addEventListener('online',()=>scheduleSync(500));
  window.addEventListener('offline',()=>{if(signedIn())setSyncStatus('Offline: will sync later');});
  document.addEventListener('visibilitychange',()=>{scheduleSync(document.hidden?0:500);});
  window.addEventListener('hashchange',()=>scheduleSync(800));
  setInterval(()=>{if(!document.hidden){redrawIfSafe();scheduleSync(0);}},60000);
  if(signedIn()&&ls.get('syncOff'))setSyncStatus('Sync is off');
  scheduleSync(800);
  window.addEventListener('online',checkAccess);
  setInterval(()=>{if(!document.hidden)checkAccess();},3600000);
  checkAccess();
}
