"use strict";
/* Certificates, numbering, due dates, backups and saving into your chosen folder. */

/* ---------- certificate numbers ----------
   PREFIX + this device's letter + 6 digits, e.g. PLUMBP-000001. The letter stops two devices giving out the
   same number with no signal. A number is given only at Mark completed, and never changes after that. */
let settings={letter:'P',used:{}};
async function loadSettings(){settings=Object.assign({letter:'P',used:{}},await kvGet('settings')||{});}
const saveSettings=()=>kvSet('settings',settings);
const cleanPrefix=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
const numberPrefix=prefix=>(cleanPrefix(prefix===undefined?company.cert_prefix:prefix)||'GS')+settings.letter;
const seqNo=(full,n)=>full+'-'+pad(n,6);
function highest(full,list,used){const re=new RegExp('^'+full+'-(\\d{6})(?!\\d)');let mx=used[full]||0;list.forEach(c=>{const m=re.exec(c.cert_no||'');if(m)mx=Math.max(mx,+m[1]);});return mx;}
const nextCertNo=prefix=>{const f=numberPrefix(prefix);return seqNo(f,highest(f,certs,settings.used)+1);};
/* remember numbers already given out, so deleting a certificate never lets its number be used twice */
async function noteNumber(no){const m=/^([A-Z0-9]{2,11})-(\d{6})(?!\d)/.exec(no||'');if(!m)return;if((settings.used[m[1]]||0)<+m[2]){settings.used[m[1]]=+m[2];await saveSettings();}}
const certLabel=c=>c.cert_no||('DRAFT'+(c.copy?' (copy)':''));
const numberBoxes=meta=>[meta.auto.cert,...(meta.auto.cert2||[])].filter(Boolean);
/* Reads the count, adds one and saves the certificate in ONE database transaction. The database runs these
   one at a time (even from two open windows), so a number cannot be given out twice. */
async function lockNumber(cert,meta){
  const db=await dbp,before={...cert};let st=null;
  await new Promise((res,rej)=>{
    const t=db.transaction(['certs','kv'],'readwrite'),store=t.objectStore('certs'),kv=t.objectStore('kv');
    let failed=null;
    const read=kv.get('settings');
    read.onsuccess=()=>{
      const all=store.getAll();
      all.onsuccess=()=>{
        st=Object.assign({letter:'P',used:{}},read.result||{});
        const saved=all.result.find(x=>x.id===cert.id);
        if(saved&&saved.cert_no){Object.assign(cert,{cert_no:saved.cert_no,cert_prefix:saved.cert_prefix,cert_seq:saved.cert_seq});}
        else{
          const full=(cleanPrefix(company.cert_prefix)||'GS')+st.letter,n=highest(full,all.result,st.used)+1;
          if(n>999999){failed=new Error('this prefix has used all its numbers. Choose a new prefix.');t.abort();return;}
          Object.assign(cert,{cert_no:seqNo(full,n),cert_prefix:full,cert_seq:n});
          st.used[full]=n;kv.put(st,'settings');
        }
        numberBoxes(meta).forEach(b=>cert.vals[b]=cert.cert_no);
        cert.status='completed';cert.updated=new Date().toISOString();delete cert.copy;
        store.put(cert);
      };
    };
    t.oncomplete=()=>res();
    /* nothing was saved, so the certificate on screen keeps no number either */
    t.onerror=t.onabort=()=>{Object.keys(cert).forEach(k=>{if(!(k in before))delete cert[k];});Object.assign(cert,before);rej(failed||t.error);};
  });
  settings=st;changed();
  const i=certs.findIndex(x=>x.id===cert.id);if(i>=0)certs[i]=cert;
  if(window.onCertSaved)window.onCertSaved(cert);
}

/* ---------- due dates ---------- */
function dueInfo(c){
  if(!c.next_due)return{text:c.status==='completed'?'Completed':'Draft',cls:c.status==='completed'?'ok':'draft',days:1e9};
  const days=Math.round((Date.parse(c.next_due+'T00:00:00Z')-Date.parse(today()+'T00:00:00Z'))/864e5);
  if(days<0)return{text:(-days)+' day'+(days===-1?'':'s')+' overdue',cls:'over',days};
  if(days<=60)return{text:days===0?'Due today':'Due in '+days+' day'+(days===1?'':'s'),cls:'soon',days};
  return{text:'Due '+fmtD(c.next_due),cls:'ok',days};
}
const isSigned=c=>c.status==='completed'||Object.keys(c.vals||{}).some(k=>/^sig/.test(k)&&c.vals[k]);
/* one live due date per customer and form: a finished newer certificate replaces the older one */
function dueList(){
  const groups=new Map(),off=new Set(customers.filter(c=>c.active===0).map(c=>c.id));
  certs.forEach(c=>{if(!c.next_due||off.has(c.customer_id))return;const k=(c.customer_id||'x'+c.id)+'|'+c.form_file;(groups.get(k)||groups.set(k,[]).get(k)).push(c);});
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
function previousCert(custId,formFile){return certs.filter(x=>x.customer_id===custId&&x.form_file===formFile).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.created||'').localeCompare(a.created||''))[0]||null;}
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
    await put('certs',cert);await noteNumber(cert.cert_no);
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
  return{app:'GazSafe Forms',version:2,exported:new Date().toISOString(),customers:src.customers,users:src.users,company:co,/* built-in blanks stay out: the app has its own, with its own box positions */forms:src.forms.filter(f=>!f.rev).map(f=>({name:f.name,file:f.file,added:f.added,data:u8ToB64(f.bytes)})),certs:src.certs};
}
async function currentData(){return{customers:await getAll('customers'),users:await getAll('users'),company:(await getAll('company'))[0]||emptyCo(),forms:await getAll('forms'),certs:await getAll('certs')};}
const backupName=()=>'GazSafe-Forms-backup-'+today()+'.json';
async function markBackup(){ls.set('lastBackup',new Date().toISOString());}
async function afterRestore(data){for(const c of data.certs||[])await noteNumber(c.cert_no);await loadAll();await seedForms();}
async function makeBackupDownload(){await saveCertNow();download(new Blob([JSON.stringify(backupData(await currentData()))],{type:'application/json'}),backupName());markBackup();toast('Backup file saved to your Downloads folder');}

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
  if(!folder.dir||!folder.ok||cert.status!=='completed')return;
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
