"use strict";
/* Beta logging and crash reports. Customer details are removed before anything is sent. */
const SYNC_URL='https://gazsafe-sync.pulse-shift.workers.dev';
const readJson=(k,d)=>{try{return JSON.parse(ls.get(k))||d;}catch(e){return d;}};
function scrub(t){
  let s=String(t==null?'':t).slice(0,1500);
  try{customers.forEach(c=>[c.name,c.company,c.contact_name].forEach(n=>{if(n&&n.length>2)s=s.split(n).join('[name]');}));}catch(e){}
  return s.replace(/[^\s@"']+@[^\s@"']+\.[a-z]{2,}/gi,'[email]').replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi,'[postcode]')
    .replace(/(^|[\s(:])(["'])[^"'\n]{3,}\2/g,'$1$2…$2').replace(/\b\d[\d ]{6,}\d\b/g,'[number]');
}
function logLine(kind,msg){const a=readJson('log',[]);a.push(new Date().toISOString().slice(5,19)+' '+kind+' '+scrub(msg).slice(0,300));ls.set('log',JSON.stringify(a.slice(-80)));}
const seenErrors=new Set();
function recordError(message,stack){
  message=scrub(message);logLine('error',message);
  if(seenErrors.has(message)||seenErrors.size>15)return;seenErrors.add(message);
  const q=readJson('logq',[]);q.push({kind:'crash',message:message.slice(0,500),detail:scrub(stack||'')+'\n--- before ---\n'+readJson('log',[]).slice(-15).join('\n')});
  ls.set('logq',JSON.stringify(q.slice(-10)));setTimeout(flushLog,1500);
}
let flushing=false;
async function flushLog(){
  /* nothing is sent until the beta and privacy notice has been accepted */
  const q=readJson('logq',[]);if(flushing||!q.length||!ls.get('terms')||!navigator.onLine)return;
  flushing=true;
  try{const headers={'Content-Type':'application/json'};const t=ls.get('token');if(t)headers.Authorization='Bearer '+t;
    const r=await fetch(SYNC_URL+'/log',{method:'POST',headers,body:JSON.stringify({entries:q,version:APP_VERSION,platform:navigator.userAgent})});
    if(r.ok)ls.set('logq',JSON.stringify(readJson('logq',[]).slice(q.length)));
  }catch(e){}finally{flushing=false;}
}
window.addEventListener('error',e=>{if(e.message)recordError(e.message,(e.error&&e.error.stack)||(e.filename+':'+e.lineno));});
window.addEventListener('unhandledrejection',e=>{const r=e.reason||{};recordError('Unfinished task: '+(r.message||r),r.stack);});
for(const level of['error','warn']){const was=console[level].bind(console);console[level]=(...a)=>{was(...a);try{
  const err=a.find(x=>x&&x.stack),text=a.map(x=>x&&x.message?x.message:String(x)).join(' ');
  if(level==='error')recordError(text,err&&err.stack);else logLine('warn',text);}catch(e){}};}
window.addEventListener('hashchange',()=>logLine('page',location.hash.split('/')[1]||'dashboard'));
window.addEventListener('online',flushLog);
logLine('start','version '+APP_VERSION);
