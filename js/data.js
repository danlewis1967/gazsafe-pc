"use strict";
/* Certificates, numbering, due dates, backups and saving into your chosen folder. */

/* ---------- certificate numbers ----------
   PREFIX-FORM-YY-LETTER-0001, e.g. ACME-CP12-26-P-0001. The prefix belongs to one business (the
   online service reserves it) and the letter to one of its devices, so two devices with no signal never give out
   the same number. The count never restarts. A number is given only at Mark completed and never changes. */
let settings={letter:'P',used:{}};
async function loadSettings(){settings=Object.assign({letter:'P',used:{}},await kvGet('settings')||{});}
const saveSettings=()=>kvSet('settings',settings);
const FORM_CODES={'Gas-Safety-Record-Template.pdf':'CP12','Gas-Service-Record-Template.pdf':'SRV','Gas-Commissioning-Installation-Record.pdf':'COM','LPG-Safety-Record-Template.pdf':'LPG','Commercial-Catering-Inspection-Record.pdf':'CP42','Mobile-Catering-Vehicle-Trailer-Safety-Record.pdf':'MOB','ND-Gas-Testing-Purging-Template.pdf':'NDT','Non-Domestic-Plant-Commissioning-Servicing-Record.pdf':'NDP','Fumes-CO-Investigation-Report.pdf':'CO','Warning-Notice-Template.pdf':'WN'};
const formCode=file=>FORM_CODES[file]||'GEN';
const cleanPrefix=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
const NUMBER_RE=/^([A-Z0-9]{1,10})-([A-Z0-9]{2,4})-(\d{2})-([A-Z])-(\d{4,6})$/;
const formatCertNo=(prefix,code,year,letter,seq)=>[prefix,code,pad(year%100,2),letter,pad(seq,4)].join('-');
function parseCertNo(no){const m=NUMBER_RE.exec(String(no||'').trim().toUpperCase());return m?{prefix:m[1],form:m[2],year:2000+ +m[3],letter:m[4],seq:+m[5]}:null;}
/* the highest count already given out for this prefix on this device letter */
function highest(prefix,letter,list,used){let mx=used[prefix+'-'+letter]||0;list.forEach(c=>{const p=c.own_no?null:parseCertNo(c.cert_no); /* typed numbers do not move the count */if(p&&p.prefix===prefix&&p.letter===letter)mx=Math.max(mx,p.seq);});return mx;}
function nextCertNo(prefix,formFile){
  const p=cleanPrefix(prefix===undefined||prefix===null?company.cert_prefix:prefix)||'YOURPREFIX';
  return formatCertNo(p,formCode(formFile||'Gas-Safety-Record-Template.pdf'),new Date().getFullYear(),settings.letter,highest(p,settings.letter,certs,settings.used)+1);
}
/* remember numbers already given out, so losing a certificate never lets its number be used twice */
async function noteNumber(no){const p=parseCertNo(no);if(!p)return;const k=p.prefix+'-'+p.letter;if((settings.used[k]||0)<p.seq){settings.used[k]=p.seq;await saveSettings();}}
const numberBoxes=meta=>[meta.auto.cert,...(meta.auto.cert2||[])].filter(Boolean);
/* BETA: the engineer may type a certificate number instead of using the automatic one. Set to false to remove it. */
const OWN_NUMBER=true;
const cleanOwnNo=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9 \-\/.]/g,'').replace(/\s+/g,' ').trim().slice(0,25);
const sameNumber=(cert,no)=>certs.filter(c=>c.id!==cert.id&&c.cert_no===no);

/* ---------- the life of a certificate: draft, then completed (issued), then perhaps amended or void ---------- */
const ISSUED=['completed','amended','void'];
const isIssued=c=>!!c&&ISSUED.includes(c.status);
const statusText=c=>({completed:'Completed',amended:'Amended',void:'Void'}[c.status]||'Draft');
const statusCls=c=>({completed:'ok',amended:'soon',void:'over'}[c.status]||'draft');
const certLabel=c=>c.cert_no||('DRAFT'+(c.copy?' (copy)':''));
/* once issued, only these may still change */
const AFTER_ISSUE=['job_ref','scheme_ref','warn','updated','photo_refs'];
/* The one way a certificate on screen is saved. Read and write share a transaction, so a second window that
   still shows the draft cannot write over a certificate that has since been issued. */
async function putCert(cert){
  const db=await dbp;let out=null;
  await new Promise((res,rej)=>{
    const t=db.transaction('certs','readwrite'),store=t.objectStore('certs'),read=store.get(cert.id);
    read.onsuccess=()=>{
      const old=read.result;if(!old)return; /* deleted meanwhile: stays deleted */
      if(isIssued(old)){out={...old};AFTER_ISSUE.forEach(k=>{if(cert[k]!==undefined)out[k]=cert[k];});}
      else out=cert;
      store.put(out);
    };
    t.oncomplete=()=>res();t.onerror=t.onabort=()=>rej(t.error);
  });
  if(out&&out!==cert){Object.keys(cert).forEach(k=>{if(!(k in out))delete cert[k];});Object.assign(cert,out);}
  changed();return out;
}
/* what the certificate said about your business on the day, so a later change of logo or name leaves it alone */
async function companySnapshot(){
  let logo='',mime='';
  if(company.logo&&company.logo.length){
    mime=company.logo_mime||'image/png';
    try{const img=await createImageBitmap(new Blob([company.logo],{type:mime})),k=Math.min(1,600/img.width),cv=document.createElement('canvas');
      cv.width=Math.max(1,Math.round(img.width*k));cv.height=Math.max(1,Math.round(img.height*k));cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
      logo=cv.toDataURL(mime==='image/png'?'image/png':'image/jpeg',.9).split(',')[1];
    }catch(e){logo=u8ToB64(company.logo);}
  }
  return{company_name:company.company_name||'',logo,logo_mime:mime};
}
const issuingCompany=cert=>{const s=cert&&isIssued(cert)&&cert.issuer;return s?{company_name:s.company_name,logo:s.logo?b64ToU8(s.logo):null,logo_mime:s.logo_mime}:company;};
/* Reads the count, adds one and saves the certificate in ONE database transaction. The database runs these
   one at a time (even from two open windows), so a number cannot be given out twice, and pressing twice gets
   the same number back. */
async function lockNumber(cert,meta){
  const prefix=cleanPrefix(company.cert_prefix);if(!prefix&&!cert.cert_no)throw new Error('choose your certificate prefix first');
  const issuer=await companySnapshot(),eng=users.find(u=>u.id===cert.engineer_id),db=await dbp,before={...cert};let st=null,out=null,original=null;
  await new Promise((res,rej)=>{
    const t=db.transaction(['certs','kv'],'readwrite'),store=t.objectStore('certs'),kv=t.objectStore('kv');
    let failed=null;
    const read=kv.get('settings');
    read.onsuccess=()=>{
      const all=store.getAll();
      all.onsuccess=()=>{
        st=Object.assign({letter:'P',used:{}},read.result||{});
        const saved=all.result.find(x=>x.id===cert.id);
        if(!saved){failed=new Error('this certificate has been deleted');t.abort();return;}
        if(isIssued(saved)){out=saved;return;}
        out={...cert,vals:{...cert.vals}};
        const now=new Date().toISOString();
        if(!out.cert_no){ /* a typed number, or one from an older version, is kept */
          const year=new Date().getFullYear(),code=formCode(out.form_file);
          let n=highest(prefix,st.letter,all.result,st.used)+1;
          while(all.result.some(x=>x.cert_no===formatCertNo(prefix,code,year,st.letter,n)))n++; /* skip any the engineer typed */
          if(n>999999){failed=new Error('this prefix has used all its numbers. Choose a new prefix.');t.abort();return;}
          Object.assign(out,{cert_no:formatCertNo(prefix,code,year,st.letter,n),cert_prefix:prefix,cert_form:code,cert_year:year,cert_letter:st.letter,cert_seq:n});
          st.used[prefix+'-'+st.letter]=n;kv.put(st,'settings');
        }
        numberBoxes(meta).forEach(b=>out.vals[b]=out.cert_no);
        Object.assign(out,{status:'completed',updated:now,issued_at:now,issued_by:(eng&&eng.full_name)||'',issued_by_id:out.engineer_id??null,issued_by_account:ls.get('email')||'',issuer});
        delete out.copy;
        store.put(out);
        if(out.amends){original=all.result.find(x=>x.id!==out.id&&x.created===out.amends_ref)||all.result.find(x=>x.id!==out.id&&x.cert_no===out.amends)||null;
          if(original){original={...original,replaced_by:out.cert_no,replaced_by_ref:out.created,updated:now};if(original.status!=='void')Object.assign(original,{status:'amended',amended_at:now});store.put(original);}}
      };
    };
    t.oncomplete=()=>res();
    /* nothing was saved, so the certificate on screen keeps no number either */
    t.onerror=t.onabort=()=>rej(failed||t.error);
  });
  Object.keys(cert).forEach(k=>{if(!(k in out))delete cert[k];});Object.assign(cert,out);
  settings=st;changed();
  const i=certs.findIndex(x=>x.id===cert.id);if(i>=0)certs[i]=cert;
  if(original){const j=certs.findIndex(x=>x.id===original.id);if(j>=0)certs[j]=original;if(window.onCertSaved)window.onCertSaved(original);}
  if(window.onCertSaved)window.onCertSaved(cert);
}
/* cancel an issued certificate. It is kept, marked VOID, and its number is never used again. */
async function voidCert(cert,reason){
  reason=String(reason||'').trim();if(!reason)throw new Error('say why it is being voided');
  const db=await dbp,eng=users.find(u=>u.id===cert.engineer_id);let out=null;
  await new Promise((res,rej)=>{
    const t=db.transaction('certs','readwrite'),store=t.objectStore('certs'),read=store.get(cert.id);let failed=null;
    read.onsuccess=()=>{
      const old=read.result;if(!old||!isIssued(old)){failed=new Error('only a completed certificate can be voided');t.abort();return;}
      if(old.status==='void'){out=old;return;}
      const now=new Date().toISOString();
      out={...old,status:'void',void_reason:reason,voided_at:now,voided_by:(eng&&eng.full_name)||ls.get('email')||'',updated:now};store.put(out);
    };
    t.oncomplete=()=>res();t.onerror=t.onabort=()=>rej(failed||t.error);
  });
  Object.assign(cert,out);changed();
  const i=certs.findIndex(x=>x.id===cert.id);if(i>=0)certs[i]=cert;
  if(window.onCertSaved)window.onCertSaved(cert);
}
/* a new draft that will replace an issued certificate. Signatures are left blank, to be signed again. */
async function amendCert(cert){
  if(!isIssued(cert)||!cert.cert_no)throw new Error('only a completed certificate can be amended');
  const open=certs.find(c=>!isIssued(c)&&(c.amends_ref?c.amends_ref===cert.created:c.amends===cert.cert_no));if(open)return open.id;
  if(cert.replaced_by)throw new Error('this one was already replaced by '+cert.replaced_by);
  const meta=(await getMeta())[cert.form_file];if(!meta)throw new Error('that form cannot be filled in the app');
  const vals={...cert.vals};sigNames(meta).forEach(n=>delete vals[n]);
  numberBoxes(meta).forEach(b=>vals[b]='DRAFT');
  const now=new Date().toISOString();
  const rec={autoCust:false,form_file:cert.form_file,form_name:cert.form_name,customer_id:cert.customer_id,customer_name:cert.customer_name,engineer_id:cert.engineer_id,cert_no:'',amends:cert.cert_no,amends_ref:cert.created,date:cert.date,undated:!!cert.undated,status:'draft',next_due:cert.next_due||'',vals,warn:cert.warn,job_ref:cert.job_ref||'',scheme_ref:'',created:now,updated:now,renewed_from:cert.id};
  rec.id=await put('certs',rec);await loadAll();return rec.id;
}

/* ---------- due dates ---------- */
function dueInfo(c){
  if(!c.next_due)return{text:statusText(c),cls:statusCls(c),days:1e9};
  const days=Math.round((Date.parse(c.next_due+'T00:00:00Z')-Date.parse(today()+'T00:00:00Z'))/864e5);
  if(days<0)return{text:(-days)+' day'+(days===-1?'':'s')+' overdue',cls:'over',days};
  if(days<=60)return{text:days===0?'Due today':'Due in '+days+' day'+(days===1?'':'s'),cls:'soon',days};
  return{text:'Due '+fmtD(c.next_due),cls:'ok',days};
}
const isSigned=c=>c.status==='completed'||c.status!=='void'&&Object.keys(c.vals||{}).some(k=>/^sig/.test(k)&&c.vals[k]);
/* one live due date per customer and form: a finished newer certificate replaces the older one */
function dueList(){
  const groups=new Map(),off=new Set(customers.filter(c=>c.active===0).map(c=>c.id));
  certs.forEach(c=>{if(!c.next_due||off.has(c.customer_id)||c.status==='void'||c.status==='amended')return;const k=(c.customer_id||'x'+c.id)+'|'+c.form_file;(groups.get(k)||groups.set(k,[]).get(k)).push(c);});
  const out=[];
  groups.forEach(list=>{list.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.created||'').localeCompare(a.created||''));out.push(list.find(isSigned)||list[0]);});
  /* customers with a last issue date typed in (or imported) that is newer than any certificate here */
  customers.forEach(c=>{
    if(c.active===0||!/^\d{4}-\d{2}-\d{2}$/.test(c.last_issue||''))return;
    if(certs.some(x=>x.customer_id===c.id&&x.next_due&&isSigned(x)&&(x.date||'')>=c.last_issue))return;
    for(let i=out.length-1;i>=0;i--)if(out[i].customer_id===c.id&&out[i].form_file==='Gas-Safety-Record-Template.pdf'&&(out[i].date||'')<c.last_issue)out.splice(i,1);
    out.push({manual:true,customer_id:c.id,customer_name:c.name,form_name:'Gas safety check',form_file:'Gas-Safety-Record-Template.pdf',cert_no:'',date:c.last_issue,next_due:addMonths(c.last_issue,12)});
  });
  return out.sort((a,b)=>a.next_due.localeCompare(b.next_due));
}

/* ---------- making certificates ---------- */
const defaultEngineer=()=>users.find(x=>x.is_default)||users[0]||null;
function previousCert(custId,formFile){return certs.filter(x=>x.customer_id===custId&&x.form_file===formFile&&x.status!=='void').sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.created||'').localeCompare(a.created||''))[0]||null;}
async function createCert(o){
  const meta=(await getMeta())[o.form];if(!meta)throw new Error('that form cannot be filled in the app');
  const f=forms.find(x=>x.file===o.form),c=customers.find(x=>x.id===o.cust),eng=users.find(u=>u.id===o.eng)||null;
  const vals=autofill(meta,c,eng,company,o.date,o.certNo||'DRAFT');
  if(o.from){
    (meta.auto.carry||[]).forEach(n=>{if(o.from.vals&&o.from.vals[n]!==undefined)vals[n]=o.from.vals[n];});
    if(!c){const A=meta.auto,names=[];[A.cus,A.job].forEach(p=>{if(p)names.push(p.name,p.co,p.pc,p.tel,p.ll,...(p.a||[]));});names.forEach(n=>{if(n&&o.from.vals[n])vals[n]=o.from.vals[n];});}
  }
  const now=new Date().toISOString();
  const rec={autoCust:!!(c||o.newCust),form_file:o.form,form_name:f?f.name:meta.name,customer_id:c?c.id:null,customer_name:c?c.name:(o.from&&o.from.customer_name)||'',engineer_id:o.eng,cert_no:o.certNo||'',date:o.date||today(),undated:!o.date&&!!meta.auto.date,status:'draft',next_due:'',vals,created:now,updated:now,renewed_from:o.from?o.from.id:null};
  rec.id=await put('certs',rec);await noteNumber(o.certNo);await loadAll();return rec.id;
}

/* the certificate being typed into */
let live=null,saveT=null,saving=Promise.resolve();
async function syncAutoCustomer(cert,meta){
  if(!cert.autoCust)return;const d=custFromForm(meta,cert.vals||{});if(!d.name)return;
  const sig=JSON.stringify(d);if(live&&live.sig===sig)return;
  if(!cert.customer_id){
    const ex=customers.find(c=>dupKey(c)===dupKey(d));
    if(ex){cert.customer_id=ex.id;cert.customer_name=ex.name;cert.autoCust=false;toast('Linked to existing customer '+ex.name);}
    else{const rec={...blankCust(),...d};rec.id=await put('customers',rec);customers.push(rec);customers.sort(byName);cert.customer_id=rec.id;cert.customer_name=d.name;toast('Customer added to your list');}
  }else{const c=customers.find(x=>x.id===cert.customer_id);if(c){let ch=false;const base=custFromForm(meta,autofill(meta,c,null,company,cert.date,cert.cert_no));Object.keys(d).forEach(k=>{if(d[k]&&d[k]!==base[k]&&c[k]!==d[k]){c[k]=d[k];ch=true;}});if(ch){await put('customers',c);toast('Customer details updated');}cert.customer_name=c.name;}}
  if(live)live.sig=sig;
}
function saveCertNow(){
  clearTimeout(saveT);saveT=null;const cur=live;if(!cur||!cur.dirty)return saving;
  const{cert,meta}=cur;cur.dirty=false;
  return saving=saving.then(async()=>{
    if(isIssued(cert)){cert.updated=new Date().toISOString();await putCert(cert);if(cur.onSaved)cur.onSaved();return;}
    /* a typed-in customer is only added once you have left the name box, never half a name */
    const k=meta.auto.cus||{};
    if(!(document.activeElement&&k.name&&document.activeElement.dataset.n===k.name))await syncAutoCustomer(cert,meta);else cur.dirty=true;
    cert.updated=new Date().toISOString();
    const A=meta.auto;
    if(A.next_due)cert.next_due=parseD(cert.vals[A.next_due]);
    const dn=A.date?parseD(cert.vals[A.date]):'';if(dn)cert.date=dn;if(A.date)cert.undated=!dn;
    /* the number box is the app's job: it shows DRAFT, then the locked number */
    if(!cert.cert_no&&A.cert&&cert.vals[A.cert]&&cert.vals[A.cert]!=='DRAFT')cert.cert_no=cert.vals[A.cert];
    numberBoxes(meta).forEach(b=>cert.vals[b]=cert.cert_no||'DRAFT');
    if(!await putCert(cert))return;if(!cert.own_no)await noteNumber(cert.cert_no);
    const i=certs.findIndex(x=>x.id===cert.id);if(i>=0)certs[i]=cert;
    if(window.onCertSaved)window.onCertSaved(cert);
    if(cur.onSaved)cur.onSaved();
  }).catch(e=>{console.error(e);cur.dirty=true;toast('Could not save: '+e.message,true);});
}
function touch(){if(!live)return;live.dirty=true;clearTimeout(saveT);saveT=setTimeout(saveCertNow,700);}
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveCertNow();});
window.addEventListener('pagehide',()=>{saveCertNow();});
window.addEventListener('beforeunload',e=>{if(live&&live.dirty){saveCertNow();e.preventDefault();e.returnValue='';}});

/* ---------- backup (a fixed layout, so older backup files can still be read) ---------- */
function backupData(src){
  const co={...src.company,logo:src.company.logo&&src.company.logo.length?u8ToB64(src.company.logo):''};
  return{app:'GazSafe Forms',version:2,exported:new Date().toISOString(),customers:src.customers,users:src.users,company:co,/* built-in blanks stay out: the app has its own, with its own box positions */forms:src.forms.filter(f=>!f.rev).map(f=>({name:f.name,file:f.file,added:f.added,data:u8ToB64(f.bytes)})),certs:src.certs,photos:src.photos||[]};
}
async function currentData(withPhotos){return{photos:withPhotos?await photosForBackup():[],customers:await getAll('customers'),users:await getAll('users'),company:(await getAll('company'))[0]||emptyCo(),forms:await getAll('forms'),certs:await getAll('certs')};}
const backupName=()=>'GazSafe-Forms-backup-'+today()+'.json';
async function markBackup(){ls.set('lastBackup',new Date().toISOString());}
async function afterRestore(data){for(const c of data.certs||[])if(!c.own_no)await noteNumber(c.cert_no);await loadAll();await seedForms();}
async function makeBackupDownload(){await saveCertNow();download(new Blob([JSON.stringify(backupData(await currentData(true)))],{type:'application/json'}),backupName());markBackup();toast('Backup file saved to your Downloads folder');}

/* ---------- your folder (Chrome and Edge) ---------- */
const folder={canUse:'showDirectoryPicker' in window,dir:null,ok:false};
/* names that are legal on both Windows and Mac */
function safeName(s,fallback){let n=String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,90).replace(/^[. ]+|[. ]+$/g,'');if(/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n))n+=' file';return n||fallback;}
function customerFolder(cert){
  const c=customers.find(x=>x.id===cert.customer_id),name=c?c.name:cert.customer_name;
  const twin=c&&customers.some(x=>x.id!==c.id&&(x.name||'').toLowerCase()===c.name.toLowerCase());
  return safeName(twin?name+' '+(c.postcode||c.id):name,'No customer');
}
function pdfName(c){
  const base=x=>[x.form_name,x.customer_name,certLabel(x)].filter(Boolean).join(' - ');
  const clash=certs.some(x=>x.id!==c.id&&base(x)===base(c));
  return safeName(base(c)+(clash?' ('+c.id+')':''),'Certificate')+'.pdf';
}
async function subDir(...parts){let d=folder.dir;for(const p of parts)d=await d.getDirectoryHandle(p,{create:true});return d;}
async function writeFile(d,name,data){const f=await d.getFileHandle(name,{create:true});const w=await f.createWritable();await w.write(data);await w.close();}
async function readText(d,name){try{return await(await(await d.getFileHandle(name)).getFile()).text();}catch(e){if(e.name==='NotFoundError')return null;throw e;}}
let writing=Promise.resolve();
const queue=fn=>writing=writing.then(fn).catch(e=>{console.error(e);toast('Could not save to your folder: '+e.message,true);});
function writeData(){
  return queue(async()=>{
    if(!folder.dir||!folder.ok)return;
    const src=await currentData();
    if(!src.customers.length&&!src.certs.length)return; /* never overwrite a good copy with an empty app */
    const text=JSON.stringify(backupData(src)),d=await subDir('Backups');
    await writeFile(d,'GazSafe-Forms-latest.json',text);
    await writeFile(d,backupName(),text);
    const dated=[];for await(const n of d.keys())if(/^GazSafe-Forms-backup-\d{4}-\d{2}-\d{2}\.json$/.test(n))dated.push(n);
    for(const n of dated.sort().slice(0,-30))await d.removeEntry(n);
    markBackup();
  });
}
let dataT=null;
window.onDataChange=()=>{if(!folder.dir||!folder.ok)return;clearTimeout(dataT);dataT=setTimeout(writeData,2000);};
async function savePdfToFolder(cert,bytes){
  const sub=customerFolder(cert),name=pdfName(cert);
  await writeFile(await subDir('Certificates',sub),name,new Blob([bytes],{type:'application/pdf'}));
  return folder.dir.name+' / Certificates / '+sub+' / '+name;
}
const pdfTimers={};
window.onCertSaved=cert=>{
  if(!folder.dir||!folder.ok||!isIssued(cert))return;
  clearTimeout(pdfTimers[cert.id]);
  pdfTimers[cert.id]=setTimeout(()=>queue(async()=>{await savePdfToFolder(cert,await buildCertPdf(cert));toast('PDF saved to your folder');}),1500);
};
async function initFolder(){
  if(!folder.canUse)return;
  try{folder.dir=await kvGet('dir')||null;if(folder.dir)folder.ok=(await folder.dir.queryPermission({mode:'readwrite'}))==='granted';}catch(e){console.warn(e);}
}
async function chooseFolder(){
  if(!folder.canUse){toast('This browser cannot save into a folder. Use Chrome or Edge.',true);return;}
  try{
    const h=await window.showDirectoryPicker({id:'gazsafe',mode:'readwrite',startIn:'documents'});
    folder.dir=h;folder.ok=true;try{await kvSet('dir',h);}catch(e){console.warn('folder not remembered',e);}
    const d=await subDir('Backups');const old=await readText(d,'GazSafe-Forms-latest.json');
    if(old){
      await writeFile(d,'Earlier copy '+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.json',old);
      if(!customers.length&&!certs.length){try{restoreBackup(JSON.parse(old));}catch(e){toast('The backup in that folder could not be read',true);}}
    }
    await writeData();toast('Saving to the folder "'+h.name+'"');
  }catch(e){if(e.name!=='AbortError'){console.error(e);toast('Could not use that folder: '+e.message,true);}}
  render();
}
async function reconnectFolder(){
  try{folder.ok=(await folder.dir.requestPermission({mode:'readwrite'}))==='granted';if(folder.ok){await writeData();toast('Folder reconnected');}}
  catch(e){toast('Could not reconnect: '+e.message,true);}
  render();
}

/* ---------- PDF actions ---------- */
async function pdfBytes(cert){await saveCertNow();return buildCertPdf(cert);}
async function savePdf(cert){
  if(isMobile())return viewPdf(cert); /* a phone saves through its Share button */
  try{
    const out=await pdfBytes(cert);
    if(folder.dir&&!folder.ok)folder.ok=(await folder.dir.requestPermission({mode:'readwrite'}))==='granted';
    if(folder.dir&&folder.ok)toast('Saved: '+await savePdfToFolder(cert,out));
    else{download(new Blob([out],{type:'application/pdf'}),pdfName(cert));toast('PDF saved to your Downloads folder');}
  }catch(e){console.error(e);toast('Could not make the PDF: '+e.message,true);}
}
/* On a phone the share button gives Save to Files, Print, email and WhatsApp. */
function sharePdfSheet(bytes,title,picture){
  const name=/\.pdf$/i.test(title)?title:title+'.pdf';
  sheet(title,(sh,close)=>{
    if(picture)sh.append(el('div',{class:'bigpages'},picture));
    const share=async()=>{
      const blob=new Blob([bytes],{type:'application/pdf'});
      try{const file=new File([blob],name,{type:'application/pdf'});
        if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return;}
      }catch(e){if(e.name==='AbortError')return;console.warn('share',e);}
      download(blob,name);toast('PDF downloaded');
    };
    sh.append(el('div',{class:'bar end'},btn('Close','',close),btn('Share, save or print','primary',share,'print')));
  },true);
}
/* a picture of the filled form, for any certificate */
function certPicture(cert,meta){
  const keepLive=live,keepView=view;live={cert,meta};view={els:new Map()};
  try{return buildPages(meta,false);}finally{live=keepLive;view=keepView;}
}
function showPdf(bytes,title,printNow){
  if(isMobile())return sharePdfSheet(bytes,title);
  let url='';const make=b=>{if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([b],{type:'application/pdf'}));return url;};
  sheet(title,(sh,close)=>{
    const fr=el('iframe',{title});sh.append(fr);
    const print=()=>{try{fr.contentWindow.focus();fr.contentWindow.print();}catch(e){window.open(url,'_blank');}};
    sh.append(el('div',{class:'bar end'},btn('Close','',close),btn('Print','primary',print,'print')));
    sh.parentNode._closed=()=>setTimeout(()=>URL.revokeObjectURL(url),1000);
    if(printNow)fr.onload=()=>{fr.onload=null;setTimeout(print,500);};
    fr.src=make(bytes);
  },true);
}
async function viewPdf(cert,printNow){try{const b=await pdfBytes(cert);if(isMobile()){const meta=(await getMeta())[cert.form_file];sharePdfSheet(b,pdfName(cert),meta?certPicture(cert,meta):null);}else showPdf(b,pdfName(cert),printNow);}catch(e){console.error(e);toast('Could not make the PDF: '+e.message,true);}}
