"use strict";
/* Import, CSV export and backup restore for GazSafe backup files. */
/* ---------- import ---------- */
async function importFlow(given){
  const[f]=given?[given]:await pickFile('',false);if(!f)return;
  try{
    const u=new Uint8Array(await f.arrayBuffer());
    if(u[0]===0x50&&u[1]===0x4B)return await importEasyInvoice(u);
    if(String.fromCharCode(...u.subarray(0,15))==='SQLite format 3')return await importCustomersDb(u);
    let text=new TextDecoder('utf-8').decode(u).replace(/^﻿/,'');
    if(text.trimStart().startsWith('{'))return restoreBackup(JSON.parse(text));
    if(/BEGIN:VCARD/i.test(text))return confirmImport(parseVcf(text),'vCard file');
    return csvFlow(text);
  }catch(e){console.error(e);toast('Could not read that file: '+e.message,true);}
}
const dupKey=c=>(c.name||'').toLowerCase().replace(/\s+/g,' ').trim()+'|'+(c.postcode||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function blankCust(){const c={};CUST_FIELDS.forEach(k=>c[k]='');c.active=1;c.date_added=today();return c;}
/* a tick list of customers: everyone ticked to start, with Select all, Select none and a search box */
function customerPicker(items,onChange){
  const picked=new Set(items);
  const count=el('b',{'aria-live':'polite'}),search=el('input',{type:'search',placeholder:'Search name or post code','aria-label':'Search the list'});
  const rows=items.map(c=>{
    const box=el('input',{type:'checkbox'});box.checked=true;
    box.onchange=()=>{if(box.checked)picked.add(c);else picked.delete(c);changed();};
    const node=el('label',{class:'pickrow'},box,el('span',{},el('b',{text:c.name||'(no name)'}),el('small',{text:[oneLine(c.address),c.postcode,c.phone].filter(Boolean).join(' · ')})));
    return{c,box,node,hay:[c.name,c.company,c.address,c.postcode,c.phone].join(' ').toLowerCase()};
  });
  const shown=()=>rows.filter(r=>!r.node.classList.contains('hidden'));
  const set=on=>()=>{shown().forEach(r=>{r.box.checked=on;if(on)picked.add(r.c);else picked.delete(r.c);});changed();};
  const all=btn('Select all','',set(true)),none=btn('Select none','',set(false));
  function changed(){count.textContent=picked.size+' of '+items.length+' selected';if(onChange)onChange(picked.size);}
  search.oninput=()=>{const q=search.value.trim().toLowerCase();rows.forEach(r=>r.node.classList.toggle('hidden',!r.hay.includes(q)));
    all.firstChild.textContent=q?'Select all shown':'Select all';none.firstChild.textContent=q?'Select none shown':'Select none';};
  const node=el('div',{class:'picker'},el('div',{class:'bar'},all,none,count),items.length>6?search:null,el('div',{class:'picklist'},...rows.map(r=>r.node)));
  changed();
  return{node,picked:()=>items.filter(c=>picked.has(c))};
}
/* nothing ticked: say so. Customers already on this device are never removed by this. */
async function blankStart(){
  const had=customers.length;
  await ask(had?'No customers selected':'Starting with a blank customer database',(sh,pick)=>sh.append(
    el('p',{text:had?'No customers were imported. The '+had+' already here '+(had===1?'is':'are')+' kept.':'No customers were selected, so your customer list is empty. You can add customers as you go, or import again later.'}),
    el('div',{class:'bar end'},btn('OK','primary',()=>pick('ok')))));
  ls.set('welcomed','1');if(route().page==='dashboard')render();else go('dashboard');
}
function confirmImport(list,label,extras){
  list=list.filter(c=>c.name&&c.name.trim());
  const have=new Set(customers.map(dupKey)),seen=new Set(),fresh=[];let dup=0;
  list.forEach(c=>{const k=dupKey(c);if(have.has(k)||seen.has(k)){dup++;return;}seen.add(k);fresh.push(c);});
  sheet('Import from '+label,(sh,close)=>{
    sh.append(el('div',{class:'kv',text:'Found '+list.length+' customer(s).'}),el('div',{class:'kv',text:dup+' already here (same name and post code) - skipped.'}));
    const go_=btn('Import','primary');
    const picker=fresh.length?customerPicker(fresh,n=>go_.firstChild.textContent=n?'Import '+n+' selected':'Import none'):null;
    if(picker)sh.append(el('p',{text:'Untick anyone you do not want, or press Select none and tick the ones you do.'}),picker.node);
    let cb=null;
    if(extras&&extras.summary){cb=el('input',{type:'checkbox'});cb.checked=true;sh.append(el('label',{class:'chk'},cb,extras.summary));}
    go_.onclick=async()=>{
      go_.disabled=true;
      const chosen=picker?picker.picked():[];
      if(chosen.length)await bulkPut('customers',chosen.map(c=>({...blankCust(),...c})));
      if(extras&&cb&&cb.checked)await extras.apply();
      await loadAll();close();
      if(!chosen.length&&(fresh.length||!customers.length))return blankStart();
      toast(chosen.length+' customer(s) imported');render();};
    if(!picker){go_.firstChild.textContent=customers.length?'Import':'Continue';if(customers.length&&!(extras&&extras.summary))go_.disabled=true;}
    sh.append(el('div',{class:'bar'},go_,btn('Cancel','',close)));
  },true);
}
/* CSV */
function parseCsv(text){
  const first=text.split(/\r?\n/)[0]||'';const cnt=ch=>(first.match(new RegExp(ch==='\t'?'\t':'\\'+ch,'g'))||[]).length;
  const d=[',',';','\t'].sort((a,b)=>cnt(b)-cnt(a))[0];
  const rows=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=ch;}
    else if(ch==='"')q=true;else if(ch===d){row.push(cur);cur='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';if(row.some(x=>x.trim()))rows.push(row);row=[];}
    else cur+=ch;}
  row.push(cur);if(row.some(x=>x.trim()))rows.push(row);return rows;
}
const TARGETS=[['','Skip this column'],['name','Name'],['first','First name'],['last','Last name'],['company','Company'],['address','Address'],['address2','Address line 2'],['town','Town / city'],['county','County'],['postcode','Post code'],['phone','Phone'],['mobile','Mobile'],['email','Email'],['account_ref','Account ref'],['notes','Notes']];
function guessTarget(h){
  h=h.toLowerCase().trim();
  if(/label|type|country|photo|birthday|website|url|title|suffix|prefix|middle|nick|group|labels/.test(h)&&!/post/.test(h))return'';
  if(/post ?code|postal|zip/.test(h))return'postcode';
  if(/town|city/.test(h))return'town';if(/county|state|region/.test(h))return'county';
  if(/e-?mail/.test(h))return'email';if(/mobile|cell/.test(h))return'mobile';if(/phone|tel/.test(h))return'phone';
  if(/first|given/.test(h))return'first';if(/last|surname|family/.test(h))return'last';
  if(/company|organi[sz]ation|business/.test(h))return'company';
  if(/(address|street).*(2|two)|line ?2/.test(h))return'address2';if(/address|street|line ?1/.test(h))return'address';
  if(/note|comment/.test(h))return'notes';if(/account|^ref/.test(h))return'account_ref';
  if(/^(full |display |customer |contact )?name$/.test(h)||/^customer|^display name|^contact name/.test(h))return'name';
  return'';
}
function csvFlow(text){
  const rows=parseCsv(text);if(rows.length<2){toast('That file has no rows',true);return;}
  const head=rows[0],body=rows.slice(1);const map=head.map(guessTarget);
  sheet('Check the columns',(sh,close)=>{
    sh.append(el('p',{class:'muted',text:body.length+' rows found. Tell me what each column holds (I have made a guess).'}));
    const t=el('table');const sels=[];
    head.forEach((h,i)=>{const s=el('select');TARGETS.forEach(([v,l])=>s.append(el('option',{value:v,text:l})));s.value=map[i];sels.push(s);
      const sample=(body.find(r=>(r[i]||'').trim())||[])[i]||'';
      t.append(el('tr',{},el('td',{},el('b',{text:h||'(no heading)'}),el('div',{class:'muted',text:sample.slice(0,40)})),el('td',{},s)));});
    sh.append(t);
    sh.append(el('div',{class:'bar'},btn('Continue','',()=>{const m=sels.map(s=>s.value);close();confirmImport(csvToCustomers(body,m),'CSV file');}),btn('Cancel','',close)));
  });
}
function csvToCustomers(rows,map){
  return rows.map(r=>{
    const v={};map.forEach((t,i)=>{if(!t)return;const x=(r[i]||'').trim();if(x&&!v[t])v[t]=x;});
    const c=blankCust();
    c.name=v.name||[v.first,v.last].filter(Boolean).join(' ')||v.company||'';
    c.company=v.company&&v.company!==c.name?v.company:(v.name&&v.company?v.company:'');
    c.address=[v.address,v.address2,v.town,v.county].filter(Boolean).join('\n');
    let pc=v.postcode||'';if(!pc){const m=PC.exec(c.address);if(m){pc=m[1]+' '+m[2];c.address=c.address.replace(PC,'').replace(/[ ,]+\n/g,'\n').replace(/[ ,]+$/,'').trim();}}
    c.postcode=fmtPostcode(pc);c.phone=v.phone||v.mobile||'';c.email=v.email||'';c.notes=v.notes||'';c.account_ref=v.account_ref||'';
    return c;});
}
/* vCard */
function parseVcf(text){
  text=text.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'');const out=[];
  const un=s=>s.replace(/\\n/gi,'\n').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\');
  const qp=s=>{try{return decodeURIComponent(s.replace(/=\n/g,'').replace(/=([0-9A-F]{2})/gi,'%$1'));}catch(e){return s;}};
  text.split(/BEGIN:VCARD/i).slice(1).forEach(card=>{
    const p={};
    card.split('\n').forEach(line=>{const i=line.indexOf(':');if(i<0)return;const left=line.slice(0,i),val=line.slice(i+1);
      const parts=left.split(';');const key=parts[0].replace(/^item\d+\./i,'').toUpperCase();const params=parts.slice(1).join(';').toUpperCase();
      const v=/QUOTED-PRINTABLE/.test(params)?qp(val):val;(p[key]=p[key]||[]).push({v,params});});
    const g=k=>p[k]&&p[k][0]?un(p[k][0].v).trim():'';
    const c=blankCust();let n='';
    if(p.N){const a=p.N[0].v.split(';');n=[a[3],a[1],a[2],a[0]].map(x=>un(x||'').trim()).filter(Boolean).join(' ');}
    c.name=g('FN')||n;const org=(p.ORG&&p.ORG[0]?p.ORG[0].v.split(';')[0]:'');c.company=un(org).trim();if(!c.name)c.name=c.company;if(c.company===c.name)c.company='';
    const tels=p.TEL||[];const t=tels.find(x=>/CELL|MOBILE/.test(x.params))||tels[0];c.phone=t?t.v.trim():'';
    c.email=g('EMAIL');c.notes=g('NOTE');
    if(p.ADR){const a=p.ADR[0].v.split(';').map(x=>un(x).trim());c.address=[a[1],a[2],a[3],a[4]].filter(Boolean).join('\n');c.postcode=fmtPostcode(a[5]||'');}
    if(c.name)out.push(c);});
  return out;
}
/* EasyInvoice backup and CUSTOMERS.db (SQLite, read with sql.js) */
let SQLm=null;
async function sqlEngine(){if(SQLm)return SQLm;await loadScript('lib/sql-wasm.js');SQLm=await initSqlJs({locateFile:f=>'lib/'+f});return SQLm;}
function qall(d,sql,p){const st=d.prepare(sql);if(p)st.bind(p);const r=[];while(st.step())r.push(st.getAsObject());st.free();return r;}
const cleanLines=t=>(t||'').replace(/\r/g,'').split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean);
async function importEasyInvoice(zipBytes){
  await loadScript('lib/fflate.min.js');
  const files=fflate.unzipSync(zipBytes);const key=Object.keys(files).find(k=>/easybooks\.data$/.test(k));
  if(!key){toast('That zip does not look like an EasyInvoice backup',true);return;}
  const SQL=await sqlEngine();const src=new SQL.Database(files[key]);
  const TITLE=/^(FAO\s+)?(Mr|Mrs|Ms|Miss|Dr|Mx|Messrs)\b/i,COMP=/\b(ltd|limited|properties|company|council|housing|trust|association|estates|lettings|management|llp|services|group|school|church|hotel|cottages?|holdings|developments?|homes)\b/i;
  const PCg=new RegExp(PC.source,'ig');
  const det={};qall(src,'select uidAccount u,uidSetting s,settingValue v from accountDetail where uidSetting in (16,17,22,26,27)').forEach(r=>{(det[r.u]=det[r.u]||{})[r.s]=r.v||'';});
  const accts=qall(src,'select uidAccount u, accountName n from account where uidAccountSubCat=11');
  const list=[];
  accts.forEach(a=>{
    const name=(a.n||'').replace(/\s+/g,' ').trim();if(!name)return;const d=det[a.u]||{};
    let lines=cleanLines(d[16]);const m=PC.exec(lines.join(' '));let pc='';
    if(m){pc=(m[1]+' '+m[2]).toUpperCase();lines=lines.map(l=>l.replace(PCg,'').replace(/^[ ,]+|[ ,]+$/g,'')).filter(Boolean);}
    let contact='';if(lines.length&&TITLE.test(lines[0])){contact=lines[0].replace(/^FAO\s+/i,'').trim();lines=lines.slice(1);}
    if(lines.length&&lines[0].toLowerCase()===name.toLowerCase())lines=lines.slice(1);
    const c=blankCust();c.name=name;c.company=(COMP.test(name)&&!TITLE.test(name))?name:'';c.contact_name=contact;c.address=lines.join('\n');c.postcode=pc;
    c.email=(d[26]||'').trim();c.notes=(d[22]||'').trim();c.account_ref=(d[17]||'').trim();
    let del=cleanLines(d[27]);if(del.length){const jm=PC.exec(del.join(' '));if(jm){c.job_postcode=(jm[1]+' '+jm[2]).toUpperCase();del=del.map(l=>l.replace(PCg,'').replace(/^[ ,]+|[ ,]+$/g,'')).filter(Boolean);}c.job_address=del.join('\n');}
    list.push(c);});
  /* the engineer's own business details */
  const bs={};qall(src,'select uidSetting s,settingValue v from businessSetting where uidBusiness=1 and uidSetting in (19,26,102)').forEach(r=>bs[r.s]=r.v||'');
  const ident=cleanLines(bs[19]);let co=null;
  if(ident.length){const m=/^(.*?)\s+T\/As?\s+(.*)$/i.exec(ident[0]);const pcIdx=ident.findIndex(l=>PC.test(l));
    const phone=(ident.find(l=>/^office/i.test(l))||'').replace(/^office:?\s*/i,''),mobile=(ident.find(l=>/^mobile/i.test(l))||'').replace(/^mobile:?\s*/i,'');
    const pm=pcIdx>=0?PC.exec(ident[pcIdx]):null;
    co={engineer:m?m[1]:'',company_name:m?m[2]:ident[0],address:ident.slice(1,pcIdx>=0?pcIdx:1).concat(pcIdx>0?[ident[pcIdx].replace(PCg,'').trim()].filter(Boolean):[]).join('\n'),postcode:pm?fmtPostcode(pm[0]):'',phone,mobile,email:(bs[26]||'').trim(),logo:bs[102]?b64ToU8(bs[102].replace(/\s/g,'')):null};}
  src.close();
  const extras=co?{summary:'Also fill in my own company name, address, phone, email and logo ('+(co.company_name||'')+') where blank',apply:()=>applyBusiness(co)}:null;
  confirmImport(list,'EasyInvoice backup',extras);
}
async function applyBusiness(co){
  const c={...company,id:1};
  ['company_name','address','postcode','phone','email'].forEach(k=>{if(!c[k]&&co[k])c[k]=co[k];});
  if((!c.logo||!c.logo.length)&&co.logo&&co.logo.length){const mime=co.logo[0]===0x89?'image/png':'image/jpeg';
    try{const s=await shrinkLogo(co.logo,mime);c.logo=s.logo;c.logo_mime=s.mime;}catch(e){console.warn('logo',e);}}
  await put('company',c);
  if(co.engineer&&!users.some(u=>u.full_name.toLowerCase()===co.engineer.toLowerCase()))
    await put('users',{full_name:co.engineer,job_title:'Gas Safe registered engineer',gas_safe_id_card_no:'',id_card_expiry:'',qualifications:'',phone:co.mobile||co.phone,email:co.email,address:co.address,postcode:co.postcode,is_default:users.length?0:1,active:1});
}
async function importCustomersDb(u8){
  const SQL=await sqlEngine();const d=new SQL.Database(u8);
  const list=qall(d,'select * from CUSTOMERS').map(r=>{const c=blankCust();CUST_FIELDS.forEach(k=>c[k]=r[k]==null?'':String(r[k]));c.active=r.active===0?0:1;c.date_added=r.date_added||today();return c;});
  let co=null;try{const r=qall(d,'select * from COMPANY where id=1')[0];if(r)co={engineer:'',company_name:r.company_name||'',address:r.address||'',postcode:r.postcode||'',phone:r.phone||'',email:r.email||'',logo:r.logo&&r.logo.length?new Uint8Array(r.logo):null};}catch(e){}
  d.close();
  confirmImport(list,'CUSTOMERS.db',co&&(co.company_name||co.logo)?{summary:'Also fill in company details and logo where blank',apply:()=>applyBusiness(co)}:null);
}
function restoreBackup(data){
  if(data.app!=='GazSafe Forms'&&data.app!=='CUSTOMERS'){toast('That is not a GazSafe backup file',true);return;}
  sheet('Restore backup',(sh,close)=>{
    sh.append(el('div',{class:'kv',text:'Backup from '+new Date(data.exported).toLocaleString('en-GB')}),el('div',{class:'kv',text:(data.customers||[]).length+' customers, '+(data.users||[]).length+' engineer(s), '+(data.forms||[]).length+' forms'}));
    const everyone=data.customers||[],certNote=el('p',{class:'muted'});
    const left=chosen=>{const keep=new Set(chosen),out=new Set(everyone.filter(c=>!keep.has(c)).map(c=>c.id));return c=>c.customer_id!=null&&out.has(c.customer_id);};
    let picker=null;
    const tell=()=>{if(!picker)return;const gone=(data.certs||[]).filter(left(picker.picked())).length;certNote.textContent=((data.certs||[]).length-gone)+' certificate(s) will be restored.'+(gone?' '+gone+' belonging to unticked customers will be left out.':'');};
    if(everyone.length){picker=customerPicker(everyone,()=>tell());sh.append(el('p',{text:'Choose which customers to bring in. Engineer and company details come too.'}),picker.node,certNote);tell();}
    const run=async replace=>{
      const chosen=picker?picker.picked():[],skip=left(chosen),wanted=(data.certs||[]).filter(c=>!skip(c));
      const strip=o=>{const{id,...r}=o;return r;};
      if(replace)for(const s of['customers','users','forms','certs'])await clearStore(s);
      /* records get new numbers on this device, so remember old -> new to keep certificates linked */
      const merge=async(store,items,existing,key)=>{const have=new Map(existing.map(x=>[key(x),x.id])),map=new Map();
        for(const it of items){const k=key(it);if(!have.has(k))have.set(k,await put(store,strip(it)));map.set(it.id,have.get(k));}return map;};
      const cmap=await merge('customers',chosen,replace?[]:customers,dupKey);
      const umap=await merge('users',data.users||[],replace?[]:users,u=>(u.full_name||'').toLowerCase());
      const hf=new Set(replace?[]:forms.map(f=>f.name));await bulkPut('forms',(data.forms||[]).filter(f=>!hf.has(f.name)).map(f=>({name:f.name,file:f.file||'',added:f.added||today(),bytes:b64ToU8(f.data)})));
      {const ck=c=>[(c.own_no?c.created:c.cert_no)||c.created,c.form_file,c.date,(c.customer_name||'').toLowerCase()].join('|');const hc=new Set(replace?[]:certs.map(ck));await bulkPut('certs',wanted.filter(c=>!hc.has(ck(c))).map(c=>({...strip(c),customer_id:cmap.get(c.customer_id)??null,engineer_id:umap.get(c.engineer_id)??null,renewed_from:null})));}
      await restorePhotos(data.photos||[],cmap,replace);
      if(data.company&&(replace||!company.company_name)){const c={...emptyCo(),...data.company,id:1,logo:data.company.logo?b64ToU8(data.company.logo):null};await put('company',c);}
      else if(data.company&&data.company.cert_prefix&&!company.cert_prefix)await put('company',{...company,cert_prefix:data.company.cert_prefix,id:1});
      await afterRestore(data);await loadAll();close();
      if(everyone.length&&!chosen.length)return blankStart();
      toast('Backup restored');render();};
    let busy=false;
    const doIt=async replace=>{if(busy)return;busy=true;
      try{await run(replace);}catch(e){console.error(e);busy=false;toast('Could not restore: '+e.message,true);}};
    sh.append(el('div',{class:'bar',style:'flex-direction:column;align-items:stretch'},
      btn('Add to what is on this computer (skip duplicates)','',()=>doIt(false)),
      btn('Replace everything on this computer','danger',async()=>{const missing=everyone.length-(picker?picker.picked().length:0);
        if(await confirmX('This deletes what is on this computer now and uses the backup instead.'+(missing?' '+missing+' unticked customer(s) will not be brought in.':'')+(signedIn()?' Because sync is on, your other devices will be changed to match.':''),'Replace',true))doIt(true);}),
      btn('Cancel','',close)));
  },true);
}

function csvEsc(s){return'"'+String(s==null?'':s).replace(/"/g,'""')+'"';}
