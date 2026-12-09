"use strict";
/* Shows the warnings from rules.js: a list on the certificate, and a pop-up when a bad answer is first given. */
const WN_FORM='Warning-Notice-Template.pdf';
const LEVEL={ID:'Immediately Dangerous (ID)',AR:'At Risk (AR)',UNSAFE:'Not safe to use',CHECK:'Check this',ADMIN:'Paperwork'};
let warnState=null; /* for the open certificate: {cert, popped:Set, box} */
let warnTimer=null,warnChanged=new Set();

/* a notice is remembered by when it was made, as a draft has no number yet (older ones by number) */
const isNotice=(c,ref)=>c.form_file===WN_FORM&&(c.created===ref||c.cert_no===ref);
/* what has already been done about a warning, or null if it is still open */
function warnDone(cert,w){
  const d=(cert.warn||{})[w.key];if(!d)return null;
  if(d.notice&&!certs.some(c=>isNotice(c,d.notice)))return null; /* that notice was deleted */
  return d;
}
function warnMark(w,what){const c=warnState.cert;c.warn={...(c.warn||{}),[w.key]:what};touch();warnDraw();}
const openWarnings=(cert,finish)=>findWarnings(cert.form_file,cert.vals,finish).filter(w=>!warnDone(cert,w));

function warnAttach(cert,after){
  const box=el('section',{class:'warnbox','aria-live':'polite'});after.after(box);
  warnState={cert,box,popped:new Set(findWarnings(cert.form_file,cert.vals).map(w=>w.key))};
  warnChanged=new Set();warnDraw();
}
function warnDraw(){
  if(!warnState)return;const{cert,box}=warnState;box.textContent='';
  const all=findWarnings(cert.form_file,cert.vals),open=all.filter(w=>!warnDone(cert,w)),done=all.filter(w=>warnDone(cert,w));
  box.hidden=!all.length;if(!all.length)return;
  const head=el('summary',{text:open.length?open.length+' warning'+(open.length===1?'':'s')+' to look at':'Warnings all dealt with'});
  const d=el('details',{},head);d.open=ls.get('warnshut')!=='1';
  head.onclick=()=>ls.set('warnshut',d.open?'1':'0');
  open.forEach(w=>d.append(el('div',{class:'warnrow '+w.level},
    el('b',{class:'lvl',text:w.level==='UNSAFE'?'ID / AR?':w.level}),el('span',{text:(w.row?w.row+': ':'')+w.msg}),
    el('span',{class:'bar tight'},w.level==='ADMIN'?btn('Go to the box','small',()=>warnGoto(w)):btn('What to do','small primary',()=>warnPopup(w)),
      w.level==='ADMIN'?btn('Ignore','small',()=>warnMark(w,{reason:'Ignored'})):null))));
  done.forEach(w=>{const x=warnDone(cert,w),n=x.notice&&certs.find(c=>isNotice(c,x.notice));
    d.append(el('div',{class:'warnrow done'},el('b',{class:'lvl',text:'✓'}),el('span',{text:(w.row?w.row+': ':'')+w.msg+' - '+(x.notice?'on Warning Notice '+(n?certLabel(n):''):x.reason)}),
      el('span',{class:'bar tight'},n?btn('Open notice','small',()=>go('cert/'+n.id)):null,btn('Undo','small',()=>{const c={...cert.warn};delete c[w.key];cert.warn=c;touch();warnDraw();}))));});
  d.append(el('p',{class:'muted warnnote',text:'Warnings are reminders, not advice. The engineer decides.'}));
  box.append(d);
}
function warnGoto(w){
  const t=document.querySelector('.formcol [data-f~="'+w.field+'"],.formcol [data-f^="'+w.field+'|"],.formcol [data-f*="|'+w.field+'"],.formcol [data-f="'+w.field+'"],.formview [data-n="'+w.field+'"]');
  if(!t){toast('That box is on the form: '+(w.row||w.msg),true);return;}
  t.scrollIntoView({block:'center'});const f=t.matches('input,textarea,button')?t:t.querySelector('input,textarea,button');if(f)f.focus({preventScroll:true});
}

function warnPopup(w,more){
  if(document.querySelector('.overlay'))return;
  const cert=warnState.cert;
  sheet(LEVEL[w.level],(sh,close)=>{
    sh.classList.add('warnsheet',w.level);
    sh.append(el('p',{},el('b',{text:[w.row,w.app,w.loc].filter(Boolean).join(' · ')})),el('p',{text:w.msg}));
    const bar=el('div',{class:'warnacts'});sh.append(el('p',{class:'muted',text:'A reminder, not advice. The engineer decides.'}),bar);
    const act=(t,cls,fn)=>bar.append(btn(t,cls,fn));
    const start=cls=>async()=>{close();await startWarningNotice(w,cls);};
    const reason=()=>{
      bar.textContent='';
      const i=el('input',{type:'text','aria-label':'Reason for dismissing',autocomplete:'off',placeholder:'Why is this not a danger?'});
      bar.append(el('label',{class:'f'},el('span',{text:'Reason for dismissing'}),i));
      act('Save reason','primary',()=>{if(!i.value.trim()){toast('Please type a reason',true);i.focus();return;}warnMark(w,{reason:'Dismissed: '+i.value.trim()});close();});
      act('Cancel','',close);i.focus();
    };
    if(w.noNotice){act('I have done this','primary',()=>{warnMark(w,{reason:'Done'});close();});act('Not yet','',close);}
    else if(w.level==='ID'||w.level==='AR'){
      act('Start Warning Notice ('+w.level+')','danger solid',start(w.level));
      if(w.safeField&&!/^no$/i.test(cert.vals[w.safeField]||'')&&!/^c_/.test(w.safeField))act('Mark not safe to use','',()=>{warnState.popped.add(w.safeField+'|UNSAFE');setVal(w.safeField,'No');close();});
      act('Dismiss with reason','',reason);act('Decide later','',close);
    }else if(w.level==='UNSAFE'){
      act('ID: start Warning Notice','danger solid',start('ID'));act('AR: start Warning Notice','primary',start('AR'));
      act('Dismiss with reason','',reason);act('Decide later','',close);
    }else{
      act('Classify ID','danger solid',start('ID'));act('Classify AR','primary',start('AR'));
      act('Rectified, retest','',()=>{close();toast('Type the new result over the old one');warnGoto(w);});
      act('Note only','',()=>{warnMark(w,{reason:'Noted'});close();});
    }
    if(more)sh.append(el('p',{class:'muted',text:more+' more in the warnings list at the top.'}));
    sh.append(el('p',{class:'muted',text:'The app suggests. You decide. Beta: the limits are not yet confirmed, so check them yourself.'}));
  });
}

/* a Warning Notice for the same customer, with the fault written in. The "actions taken" boxes are left for the engineer. */
async function startWarningNotice(w,cls){
  const src=warnState.cert;
  try{
    await saveCertNow();
    const metas=await getMeta(),M=metas[WN_FORM],S=metas[src.form_file];
    if(!M||!forms.some(f=>f.file===WN_FORM)){toast('The blank Warning Notice is missing - restore it under Blank forms',true);return;}
    let n=certs.find(c=>c.form_file===WN_FORM&&!isIssued(c)&&(c.from_ref?c.from_ref===src.created:(!!src.cert_no&&c.from_cert===src.cert_no)));
    if(!n){
      const id=await createCert({form:WN_FORM,cust:src.customer_id,eng:src.engineer_id,date:''});
      n=certs.find(c=>c.id===id);n.from_ref=src.created;n.customer_name=n.customer_name||src.customer_name;
      ['cus','job'].forEach(p=>{const a=S.auto[p],b=M.auto[p];if(!a||!b)return;
        ['name','co','pc','tel'].forEach(k=>{if(a[k]&&b[k]&&src.vals[a[k]])n.vals[b[k]]=src.vals[a[k]];});
        const lines=(a.a||[]).map(x=>src.vals[x]).filter(Boolean);
        if(lines.length&&b.a){if(lines.length>b.a.length)lines.push(lines.splice(b.a.length-1).join(', '));b.a.forEach((x,i)=>{if(lines[i])n.vals[x]=lines[i];else delete n.vals[x];});}
      });
    }
    const fault=w.fault||w.msg.split('. ')[0].replace(/\.$/,'');
    let r=[1,2,3,4,5,6].find(i=>n.vals['u'+i+'_1']===(w.loc||undefined)&&n.vals['u'+i+'_2']===(w.app||undefined)&&n.vals['u'+i+'_3']===fault);
    if(!r)r=[1,2,3,4,5,6].find(i=>![1,2,3,4,5,6].some(k=>n.vals['u'+i+'_'+k]));
    if(!r){toast('That Warning Notice is full. Mark it completed, then start another.',true);go('cert/'+n.id);return;}
    const set=(k,v)=>{if(v)n.vals[k]=v;};
    set('u'+r+'_1',w.loc);set('u'+r+'_2',w.app);set('u'+r+'_3',fault);set('u'+r+'_4',cls);set(cls==='ID'?'c_1':'c_2',true);
    n.updated=new Date().toISOString();await putCert(n);
    src.warn={...(src.warn||{}),[w.key]:{notice:n.created,cls}};src.updated=n.updated;await putCert(src);
    await loadAll();
    toast('Warning Notice started. Tick what you actually did. Press Back to return.');
    go('cert/'+n.id);
  }catch(e){console.error(e);toast('Could not start the notice: '+e.message,true);}
}

/* called after every answer. A typed box waits until you leave it, so a half-typed number never sets it off. */
function warnLater(name){
  if(name)warnChanged.add(name);
  clearTimeout(warnTimer);warnTimer=setTimeout(warnRun,80);
}
function warnRun(){
  if(!warnState||!live||live.cert!==warnState.cert)return;
  const a=document.activeElement,typing=a&&a.matches&&a.matches('input[type=text],textarea')&&[...warnChanged].some(n=>a.dataset.n===n||(a.dataset.f||'').split('|').includes(n));
  if(typing)return;
  warnDraw();
  const now=findWarnings(warnState.cert.form_file,warnState.cert.vals),keys=new Set(now.map(w=>w.key));
  warnState.popped.forEach(k=>{if(!keys.has(k))warnState.popped.delete(k);});
  const fresh=now.filter(w=>w.level!=='ADMIN'&&!warnState.popped.has(w.key)&&!warnDone(warnState.cert,w));
  warnChanged=new Set();
  if(!fresh.length||document.querySelector('.overlay'))return;
  fresh.forEach(w=>warnState.popped.add(w.key));
  warnPopup(fresh[0],fresh.length-1);
}
document.addEventListener('focusout',()=>{if(warnState&&warnChanged.size)warnLater();});
