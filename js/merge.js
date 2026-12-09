"use strict";
/* Merge duplicate customers. Finds likely duplicates, lets the engineer pick which details to keep, moves every
   certificate to the kept customer, then removes the other one. A backup is saved first and the last merge can be undone. */

const digits=s=>(s||'').replace(/\D/g,'');
const normName=s=>(s||'').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr|mx)\b\.?/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const normPost=s=>(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const surname=s=>{const w=normName(s).split(' ').filter(Boolean);return w.length?w[w.length-1]:'';};

/* two customers that look like the same person or place */
function sameCustomer(a,b){
  if(a.email&&b.email&&a.email.trim().toLowerCase()===b.email.trim().toLowerCase())return'same email';
  if(digits(a.phone).length>=7&&digits(a.phone)===digits(b.phone))return'same phone number';
  const na=normName(a.name),nb=normName(b.name),pa=normPost(a.postcode),pb=normPost(b.postcode);
  if(na&&na===nb&&(!pa||!pb||pa===pb))return'same name';
  if(pa&&pa===pb&&surname(a.name)&&surname(a.name)===surname(b.name))return'same postcode and surname';
  return'';
}

/* groups of customers that may be duplicates: [{members:[...], why:'...'}] */
function findDuplicateGroups(){
  const list=customers.slice(),parent=new Map(list.map(c=>[c.id,c.id])),why=new Map();
  const find=x=>{while(parent.get(x)!==x){parent.set(x,parent.get(parent.get(x)));x=parent.get(x);}return x;};
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const r=sameCustomer(list[i],list[j]);
    if(r){const a=find(list[i].id),b=find(list[j].id);if(a!==b){parent.set(a,b);}why.set(find(list[i].id),r);}
  }
  const groups=new Map();
  list.forEach(c=>{const r=find(c.id);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(c);});
  return[...groups.entries()].filter(([,m])=>m.length>1).map(([r,m])=>({members:m.sort((x,y)=>(x.id||0)-(y.id||0)),why:why.get(r)||'looks the same'}));
}

const certCount=c=>certs.filter(x=>x.customer_id===c.id).length;
const custLabels=()=>{const m={};(typeof CF!=='undefined'?CF:[]).forEach(([,l])=>l.forEach(([k,t])=>m[k]=t.replace(/ \*$/,'')));
  Object.assign(m,{job_name:'Job name',job_address:'Job address',job_postcode:'Job postcode',job_phone:'Job phone',account_ref:'Account ref.',notes:'Notes',last_issue:'Last issue date'});return m;};
const blank=v=>v==null||String(v).trim()==='';

/* which value to keep for each detail, given the customer being kept and the one being merged in */
function mergedDetails(keep,other,picks){
  const out={...keep};
  CUST_FIELDS.forEach(k=>{
    const a=keep[k],b=other[k];
    if(blank(a)&&!blank(b))out[k]=b;
    else if(!blank(a)&&!blank(b)&&String(a).trim()!==String(b).trim()){
      const p=picks&&picks[k];
      if(p==='other')out[k]=b;
      else if(p==='both')out[k]=String(a).trim()+'\n'+String(b).trim();
      else out[k]=a;
    }
  });
  if(keep.active===0&&other.active!==0)out.active=1;
  return out;
}

async function moveCertificates(fromId,toId){
  const ids=certs.filter(c=>c.customer_id===fromId).map(c=>c.id);
  for(const id of ids){
    await tx('certs',st=>{const r=st.get(id);r.onsuccess=()=>{const c=r.result;if(c){c.customer_id=toId;st.put(c);}};});
  }
  const pids=photoCache.filter(p=>p.cust===fromId).map(p=>p.id);
  for(const id of pids){const p=photoCache.find(x=>x.id===id);p.cust=toId;await put('photos',p);}
  changed();return{certs:ids,photos:pids};
}

/* do the merge. Returns what is needed to undo it. */
async function doMerge(keep,other,picks){
  const before={keep:{...keep},other:{...other}};
  const moved=await moveCertificates(other.id,keep.id);
  const merged=mergedDetails(keep,other,picks);
  await put('customers',merged);
  await del('customers',other.id);
  await loadAll();
  const undo={keepBefore:before.keep,other:before.other,moved:moved.certs,movedPhotos:moved.photos,at:new Date().toISOString()};
  try{ls.set('lastMerge',JSON.stringify(undo));}catch(e){}
  return undo;
}
async function undoMerge(){
  let u;try{u=JSON.parse(ls.get('lastMerge')||'null');}catch(e){u=null;}
  if(!u)return false;
  await put('customers',u.other);                       /* the removed customer comes back with the same number */
  await put('customers',u.keepBefore);                  /* the kept customer's details go back as they were */
  for(const id of u.moved){await tx('certs',st=>{const r=st.get(id);r.onsuccess=()=>{const c=r.result;if(c){c.customer_id=u.other.id;st.put(c);}};});}
  for(const id of u.movedPhotos||[]){const p=photoCache.find(x=>x.id===id);if(p){p.cust=u.other.id;await put('photos',p);}}
  changed();ls.set('lastMerge','');await loadAll();return true;
}

async function mergeBackup(){
  try{await saveCertNow();
    const text=JSON.stringify(backupData(await currentData(true)));
    if(folder&&folder.dir&&folder.ok){
      const d=await subDir('Backups');
      await writeFile(d,'GazSafe-Forms-before-merge-'+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')+'.json',text);
      toast('Backup saved to your folder');
    }else await makeBackupDownload();
    return true;}catch(e){console.warn(e);return false;}
}

/* the screen where two customers are compared */
function mergeScreen(a,b,done){
  sheet('Merge customers',(sh,close)=>{
    const labels=custLabels();let keep=a,other=b;const picks={};
    const body=el('div',{class:'stack'});
    const draw=()=>{
      body.replaceChildren();
      body.append(el('p',{text:'Two customers will become one. All certificates move across. Which one do you want to keep?'}));
      const choose=(c,o)=>btn((c.name||'Unnamed')+(certCount(c)?' ('+certCount(c)+' certificate'+(certCount(c)===1?'':'s')+')':''),keep===c?'primary':'',()=>{keep=c;other=o;Object.keys(picks).forEach(k=>delete picks[k]);draw();});
      body.append(el('div',{class:'bar'},choose(a,b),choose(b,a)));
      const diffs=CUST_FIELDS.filter(k=>!blank(keep[k])&&!blank(other[k])&&String(keep[k]).trim()!==String(other[k]).trim());
      if(diffs.length){
        body.append(el('h4',{text:'These details are different. Tap the one to keep.'}));
        diffs.forEach(k=>{
          const row=el('div',{class:'stack'});
          const cur=picks[k]||'keep';
          const opt=(val,t,v)=>btn(String(val).replace(/\n/g,', '),cur===v?'primary':'',()=>{picks[k]=v;draw();});
          row.append(el('b',{text:labels[k]||k}),el('div',{class:'bar'},opt(keep[k],'',' keep'.trim()),opt(other[k],'','other'),k==='notes'||k==='address'?btn('Keep both',cur==='both'?'primary':'',()=>{picks[k]='both';draw();}):null));
          body.append(row);
        });
      }else body.append(el('p',{class:'muted',text:'No details clash. Anything one has and the other lacks is filled in for you.'}));
      const filled=CUST_FIELDS.filter(k=>blank(keep[k])&&!blank(other[k])).map(k=>labels[k]||k);
      if(filled.length)body.append(el('p',{class:'muted',text:'Filled in from the other one: '+filled.join(', ')+'.'}));
      body.append(el('p',{text:certCount(other)+' certificate'+(certCount(other)===1?'':'s')+' will move to '+(keep.name||'the kept customer')+'. Completed certificates stay locked and unchanged.'}),
        el('p',{class:'muted',text:'A backup is saved first. You can undo this merge straight afterwards.'}));
      body.append(el('div',{class:'bar'},btn('Merge','primary',async()=>{
        const ok=await mergeBackup();
        if(!ok&&!await confirmX('The backup could not be saved. Merge anyway?','Merge anyway',true))return;
        const k=keep,o=other;await doMerge(k,o,picks);close();toast('Merged into '+(k.name||'customer'));if(done)done();else render();
      },'check'),btn('Cancel','',close)));
    };
    draw();sh.append(body);
  },true);
}

/* "Find duplicates" */
function duplicatesSheet(){
  sheet('Possible duplicates',(sh,close)=>{
    const body=el('div',{class:'stack'});
    const draw=()=>{
      body.replaceChildren();
      const groups=findDuplicateGroups();
      let canUndo=false;try{canUndo=!!JSON.parse(ls.get('lastMerge')||'null');}catch(e){}
      if(!groups.length)body.append(el('p',{text:'No duplicates found. Every customer looks different.'}));
      else body.append(el('p',{text:groups.length+' possible duplicate'+(groups.length===1?'':'s')+'. Nothing changes until you press Merge and confirm.'}));
      groups.forEach(g=>{
        const card=el('div',{class:'card pad'});
        card.append(el('b',{text:'Possible match: '+g.why}));
        g.members.forEach(c=>card.append(el('p',{text:[c.name,[c.address,c.postcode].filter(Boolean).join(', '),c.phone].filter(Boolean).join(' · ')+(certCount(c)?' ('+certCount(c)+' cert'+(certCount(c)===1?'':'s')+')':'')+(c.active===0?' (archived)':'')})));
        card.append(el('div',{class:'bar'},btn(g.members.length>2?'Merge the first two':'Merge these two','primary',()=>mergeScreen(g.members[0],g.members[1],()=>draw()),'merge')));
        body.append(card);
      });
      if(canUndo)body.append(el('div',{class:'bar'},btn('Undo last merge','',async()=>{if(await undoMerge()){toast('Merge undone');draw();render();}},'undo')));
      body.append(el('div',{class:'bar'},btn('Close','',close)));
    };
    draw();sh.append(body);
  },true);
}

/* from one customer: pick who to merge with */
function pickMergePartner(c){
  sheet('Merge '+(c.name||'customer')+' with…',(sh,close)=>{
    const list=el('div',{class:'stack'}),fill=v=>{
      const t=(v||'').trim().toLowerCase();
      const rows=customers.filter(x=>x.id!==c.id&&(!t||[x.name,x.company,x.address,x.postcode,x.phone,x.email].join(' ').toLowerCase().includes(t))).slice(0,30);
      list.replaceChildren(...(rows.length?rows.map(x=>btn((x.name||'Unnamed')+(x.postcode?' · '+x.postcode:''),'',()=>{close();mergeScreen(c,x,()=>go('customers'));})):[el('p',{class:'muted',text:'Nobody found.'})]));
    };
    sh.append(el('p',{text:'Choose the other customer. You will see both before anything changes.'}),searchBox('Search customers','',fill),list,el('div',{class:'bar'},btn('Cancel','',close)));
    fill('');
  });
}
