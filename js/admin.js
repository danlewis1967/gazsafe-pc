"use strict";
/* The owner's page. It holds no secrets: everything needs the admin key, which is typed in each time. */
const URL_='https://gazsafe-sync.pulse-shift.workers.dev';
const $=s=>document.querySelector(s);
const el=(tag,props,...kids)=>{const e=document.createElement(tag);Object.assign(e,props);e.append(...kids.filter(x=>x!=null));return e;};
let key='';
async function call(what,more){
  const r=await fetch(URL_+'/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,do:what,...more})});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Server problem');return d;
}
const say=t=>$('#msg').textContent=t;
const run=fn=>async()=>{try{say('Working…');await fn();}catch(e){say(e.message);}};
const button=(t,fn)=>el('button',{type:'button',textContent:t,onclick:run(fn)});
const when=t=>t?new Date(t).toLocaleString('en-GB'):'never';
/* the same scrambling the app does, so a temporary password works */
async function derive(email,password){
  const enc=new TextEncoder(),k=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('gazsafe|'+email.trim().toLowerCase()),iterations:200000},k,256);
  return[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function save(name,data){const a=el('a',{href:URL.createObjectURL(new Blob([data],{type:'application/json'})),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
/* turn one tester's synced records into an ordinary GazSafe backup file */
function asBackup(x){
  const list=t=>x.records.filter(r=>r.type===t&&!r.deleted).map(r=>({uid:r.uid,...JSON.parse(r.data,(k,v)=>v&&typeof v==='object'&&typeof v.$b==='string'?v.$b:v)}));
  const customers=list('customers'),users=list('users'),certs=list('certs');
  const number=a=>new Map(a.map((r,i)=>[r.uid,i+1]));const c=number(customers),u=number(users),k=number(certs);
  customers.forEach(r=>r.id=c.get(r.uid));users.forEach(r=>r.id=u.get(r.uid));
  certs.forEach(r=>{r.id=k.get(r.uid);r.customer_id=c.get(r.customer_id)||null;r.engineer_id=u.get(r.engineer_id)||null;r.renewed_from=k.get(r.renewed_from)||null;});
  [...customers,...users,...certs].forEach(r=>delete r.uid);
  const co=list('company')[0]||null;if(co)delete co.uid;
  const forms=list('forms').map(f=>({name:f.name,file:f.file||'',added:f.added,data:f.bytes}));
  return{app:'GazSafe Forms',version:2,exported:new Date().toISOString(),customers,users,certs,company:co,forms};
}
async function open_(){
  const d=await call('overview'),out=$('#out');out.textContent='';say('');
  out.append(el('h2',{textContent:'Invite codes'}));
  d.invites.forEach(i=>out.append(el('div',{className:'box'},el('b',{textContent:i.code}),' — '+i.used+' of '+i.places+' places used',
    el('div',{className:'row'},button('One more place',async()=>{await call('places',{code:i.code,places:i.places+1});await open_();}),
      button('Stop new sign-ups',async()=>{await call('places',{code:i.code,places:i.used});await open_();})))));
  out.append(el('h2',{textContent:'Testers ('+d.testers.length+')'}));
  d.testers.forEach(t=>out.append(el('div',{className:'box'},el('b',{textContent:t.name+(t.business?' — '+t.business:'')}),
    el('div',{textContent:t.email+' · Gas Safe '+t.gas_safe_no}),
    el('div',{className:'muted',textContent:'Joined '+when(t.created)+' · '+t.devices+' device(s) · last seen '+when(t.last_seen)+' · version '+(t.version||'?')+' · '+t.customers+' customers, '+t.certs+' certificates'}),
    el('div',{className:'row'},
      button('Temporary password',async()=>{
        const p=[...crypto.getRandomValues(new Uint8Array(10))].map(x=>'abcdefghjkmnpqrstuvwxyz23456789'[x%31]).join('');
        await call('reset',{account:t.id,pass:await derive(t.email,p)});say('Temporary password for '+t.email+' is:  '+p+'   (their devices are signed out; ask them to change it)');}),
      button('Download their records',async()=>{if(!confirm('Download all of '+t.name+'’s records? Only do this to help them.'))return say('');
        save('GazSafe-recovered-'+t.id+'.json',JSON.stringify(asBackup(await call('export',{account:t.id}))));say('Saved. Send it to them to restore under Import & backup.');}),
      button('Delete account',async()=>{if(!confirm('Delete '+t.name+'’s account and online records for good?'))return say('');await call('delete',{account:t.id});await open_();})))));
  out.append(el('h2',{textContent:'Problem reports and errors'}),el('div',{className:'row'},button('Send a test alert',async()=>{const r=await call('test-alert');say(r.delivered?'Test alert sent.':'The alert service is busy. It will be tried again every 10 minutes.');}),button('Refresh',open_)));
  d.logs.forEach(l=>out.append(el('details',{className:'box'},el('summary',{textContent:when(l.at)+' · '+l.kind+' · '+(l.name||'not signed in')+' · '+l.message}),
    el('pre',{textContent:(l.detail||'')+'\n\nversion '+(l.version||'?')+' · '+(l.platform||'')}))));
  if(!d.logs.length)out.append(el('p',{textContent:'Nothing logged.'}));
}
$('#in').onsubmit=e=>{e.preventDefault();key=$('#key').value.trim();run(open_)();};
