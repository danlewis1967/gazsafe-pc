"use strict";
/* Beta test screens: the one-off warning and privacy notice, joining, signing in and reporting problems. */
const TERMS='1';
const BETA_CONTACT='danlewis1967@duck.com';
const TERMS_TEXT=[
  ['This is a test (Beta) version',[
    'GazSafe is still being tested. It can have mistakes, stop working or lose records.',
    'Check every certificate carefully before you give it to anyone. You are responsible for what it says.',
    'Safety warnings are only a prompt. Their limits are not yet confirmed, and they do not catch every fault. No warning does not mean it is safe.',
    'Keep your own paper or manual records, and your own copies of PDFs, if necessary. Do not rely on this app as your only record.']],
  ['Where your records are kept',[
    'Your records are kept on this device. The app works with no signal.',
    'If you sign up for sync, a copy of your customers, certificates, signatures, engineer and company details, logo and any forms you add is also kept online, in a database run for this test on Cloudflare in the European Union. It is sent over an encrypted (https) connection.',
    'Sync is not a backup. A deletion or a mistake on one device is copied to the others.']],
  ['Who can see them',[
    'Dan Lewis runs this test. He is able to read, copy and recover the records you sync, including your customers’ details. He will look only to fix a problem or to help you get records back. They are not sold or used for advertising.',
    'You remain responsible for your customers’ information under UK data protection law (GDPR). Only add it to this test if you are happy it can be handled this way.']],
  ['Problem reports',[
    'If the app hits an error it sends a short report: the error, the app version, the type of device and browser, and the screens used just before. Customer details are removed automatically before it is sent.',
    'Dan gets a phone alert when someone joins or reports a problem. The alert holds no names or details.']],
  ['Leaving',[
    'Sync & beta, Delete my online account removes your online copy. Records on your own devices stay there.',
    'Earlier copies of changed or deleted records, and problem reports, are removed after about 90 days.',
    'Questions, or to ask for your records or their removal: Dan Lewis, '+BETA_CONTACT]]];
function termsBody(){
  const box=el('div',{class:'terms',tabindex:'0','aria-label':'Beta warning and privacy notice'});
  TERMS_TEXT.forEach(([h,list])=>box.append(el('h2',{text:h}),el('ul',{},...list.map(t=>el('li',{text:t})))));
  return box;
}
/* shown once, before anything else can be used */
function showGate(then){
  const rest=[$('#side'),$('#page')];rest.forEach(x=>x.inert=true);
  const tick=el('input',{type:'checkbox',id:'agree'});
  const go_=btn('Agree and continue','primary',()=>{ls.set('terms',TERMS);ls.set('termsAt',new Date().toISOString());gate.remove();rest.forEach(x=>x.inert=false);logLine('start','notice accepted');then();});
  go_.disabled=true;tick.onchange=()=>go_.disabled=!tick.checked;
  const gate=el('div',{class:'gate',role:'dialog','aria-modal':'true','aria-label':'Before you start'},
    el('div',{class:'gatebox'},el('h1',{text:'Before you start'}),el('p',{class:'warn',text:'Beta test version. Keep manual records if necessary.'}),termsBody(),
      el('label',{class:'chk big'},tick,'I have read this and I agree'),el('div',{class:'bar end'},go_)));
  document.body.append(gate);
}
function field(label,attrs){const i=el('input',attrs);return[labelled(label,i),i];}
/* ---------- the Sync & beta page ---------- */
let inviteCode='';
function renderSync(root,id){
  if(route().page==='join'&&id){inviteCode=decodeURIComponent(id);ls.set('invite',inviteCode);}
  root.append(header('Sync & beta','Keep your phone and computer showing the same records'));
  const status=el('b',{'data-syncstatus':'1',text:syncText||(ls.get('lastSync')?'Last synced '+new Date(ls.get('lastSync')).toLocaleString('en-GB'):'Not synced yet')});
  const left=el('div',{class:'stack'}),right=el('div',{class:'stack'});
  if(signedIn())left.append(card('Sync is on',el('div',{class:'pad'},
      el('p',{},'Signed in as ',el('b',{text:ls.get('email')||''})),el('p',{},status),
      el('p',{class:'muted',text:'It syncs by itself when you have a signal. Certificates made on this device have the letter '+settings.letter+'.'}),
      el('div',{class:'bar'},btn('Sync now','primary',async()=>{await syncNow();toast(syncText);}),btn('Change password','',passwordSheet),btn('Sign out','',signOutSheet),btn('Delete my online account','danger',leaveSheet)))),
    card('Add your other device',el('div',{class:'pad'},el('ol',{class:'steps'},
      ...['On the other phone or computer, open the same web address and install the app.','Open it, agree to the notice, then choose Sync & beta (under More on a phone).','Use "I already have an account" with the same email and password.'].map(t=>el('li',{text:t}))))));
  else left.append(joinCard(),signInCard());
  right.append(card('Something wrong?',el('div',{class:'pad'},el('p',{text:'Tell us what happened. It goes straight to Dan.'}),el('div',{class:'bar'},btn('Report a problem','primary',reportSheet)),el('p',{class:'muted',text:'Or email '+BETA_CONTACT}))),
    card('Beta test',el('div',{class:'pad'},el('p',{class:'warn',text:'This is a test version. Check every certificate and keep manual records if necessary.'}),
      el('div',{class:'bar'},btn('Read the warning and privacy notice','',()=>sheet('Warning and privacy notice',(sh,close)=>sh.append(termsBody(),el('div',{class:'bar end'},btn('Close','',close))),true))),
      el('p',{class:'muted',text:'Version '+APP_VERSION+' ('+APP_BUILT+')'}))));
  root.append(el('div',{class:'split even'},left,right));
}
/* a form that shows its own error and cannot be sent twice */
function accountForm(title,intro,fields,label,run){
  const err=el('p',{class:'warn hidden',role:'alert'}),go_=el('button',{type:'submit',class:'btn primary'},el('span',{text:label}));
  const f=el('form',{class:'pad',novalidate:''},intro?el('p',{text:intro}):null,...fields.map(x=>x[0]),err,el('div',{class:'bar'},go_));
  f.onsubmit=async e=>{e.preventDefault();err.className='warn hidden';go_.disabled=true;go_.firstChild.textContent='Please wait…';
    try{await run();}catch(x){err.textContent=x.message;err.className='warn';}
    go_.disabled=false;go_.firstChild.textContent=label;};
  return card(title,f);
}
const emailOk=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function joinCard(){
  const code=field('Invite code',{type:'text',value:inviteCode||ls.get('invite')||'',autocapitalize:'characters',autocomplete:'off',spellcheck:'false',id:'j_code'});
  const u=defaultEngineer()||{};
  const name=field('Your name',{type:'text',value:u.full_name||'',autocomplete:'name',id:'j_name'});
  const biz=field('Business name',{type:'text',value:company.company_name||'',autocomplete:'organization',id:'j_biz'});
  const reg=field('Gas Safe registration number',{type:'text',value:company.gas_safe_reg_no||'',inputmode:'numeric',id:'j_reg'});
  const email=field('Email',{type:'email',autocomplete:'username',autocapitalize:'off',id:'j_email'});
  const p1=field('Choose a password (8 or more characters)',{type:'password',autocomplete:'new-password',id:'j_p1'});
  const p2=field('Type the password again',{type:'password',autocomplete:'new-password',id:'j_p2'});
  return accountForm('Join the test','Use the invite code you were sent. Do this once, on your first device.',[code,name,biz,reg,email,p1,p2],'Create my account',async()=>{
    const e=email[1].value.trim().toLowerCase();
    if(!code[1].value.trim())throw new Error('Type your invite code');
    if(!name[1].value.trim())throw new Error('Type your name');
    if(!reg[1].value.trim())throw new Error('Type your Gas Safe registration number. This test is for registered engineers only.');
    if(!emailOk(e))throw new Error('Type a real email address');
    if(p1[1].value.length<8)throw new Error('The password needs 8 or more characters');
    if(p1[1].value!==p2[1].value)throw new Error('The two passwords are not the same');
    const res=await api('/register',{invite:code[1].value.trim().toUpperCase(),email:e,name:name[1].value.trim(),business:biz[1].value.trim(),gasSafe:reg[1].value.trim(),pass:await derive(e,p1[1].value),terms:TERMS,label:deviceLabel(),letter:settings.letter,version:APP_VERSION});
    await joined(res,e,'You are signed up. Syncing now.');
  });
}
function signInCard(){
  const email=field('Email',{type:'email',autocomplete:'username',autocapitalize:'off',id:'s_email'});
  const pass=field('Password',{type:'password',autocomplete:'current-password',id:'s_pass'});
  return accountForm('I already have an account','For your second device, or after signing out. Forgotten your password? Email '+BETA_CONTACT+' and you will be given a new one.',[email,pass],'Sign in',async()=>{
    const e=email[1].value.trim().toLowerCase();
    if(!emailOk(e)||!pass[1].value)throw new Error('Type your email and password');
    const res=await api('/login',{email:e,pass:await derive(e,pass[1].value),label:deviceLabel(),letter:settings.letter,version:APP_VERSION});
    await joined(res,e,'Signed in. Fetching your records.');
  });
}
async function joined(res,email,msg){
  await startSession(res,email);ls.del('invite');inviteCode='';toast(msg);go('sync');
  await syncNow();banner();
}
function passwordSheet(){
  sheet('Change password',(sh,close)=>{
    const old=field('Current password',{type:'password',autocomplete:'current-password'}),p=field('New password (8 or more characters)',{type:'password',autocomplete:'new-password'});
    sh.append(old[0],p[0],el('div',{class:'bar end'},btn('Cancel','',close),btn('Change','primary',async()=>{
      if(p[1].value.length<8)return toast('The new password needs 8 or more characters',true);
      try{const e=ls.get('email');await api('/password',{old:await derive(e,old[1].value),pass:await derive(e,p[1].value)});close();toast('Password changed');}catch(x){toast(x.message,true);}
    })));
  });
}
async function signOutSheet(){
  if(!await confirmX('Stop syncing this device? The records stay on it. Anything not yet synced stays only here until you sign in again.','Sign out'))return;
  await syncNow();await syncForget(true);toast('Signed out');render();
}
function leaveSheet(){
  sheet('Delete my online account',(sh,close)=>{
    const p=field('Your password',{type:'password',autocomplete:'current-password'});
    sh.append(el('p',{text:'This removes your account and the online copy of your records for good. Records already on your devices stay there, and they stop syncing.'}),p[0],
      el('div',{class:'bar end'},btn('Cancel','',close),btn('Delete online account','danger solid',async()=>{
        try{await api('/delete-account',{pass:await derive(ls.get('email'),p[1].value)});close();await syncForget();toast('Your online account has been deleted');render();}catch(x){toast(x.message,true);}
      })));
  });
}
function reportSheet(){
  sheet('Report a problem',(sh,close)=>{
    const t=el('textarea',{rows:'6',id:'report'});
    sh.append(el('p',{text:'What were you doing, and what went wrong?'}),el('p',{class:'warn',text:'Please do not type customer names or addresses.'}),t,
      el('div',{class:'bar end'},btn('Cancel','',close),btn('Send','primary',async()=>{
        if(!t.value.trim())return toast('Type a few words first',true);
        const q=readJson('logq',[]);q.push({kind:'report',message:scrub(t.value.trim()),detail:(signedIn()?'':'Not signed in. ')+'Screen: '+location.hash.split('/')[1]+'\n'+readJson('log',[]).slice(-40).join('\n')});
        ls.set('logq',JSON.stringify(q.slice(-10)));close();await flushLog();
        toast(readJson('logq',[]).length?'Saved. It will be sent when you have a signal.':'Sent. Thank you.');
      })));
    t.focus();
  });
}
