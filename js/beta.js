"use strict";
/* Beta test screens: the one-off warning and privacy notice, joining, signing in and reporting problems. */
const TERMS='2';
const BETA_CONTACT='danlewis1967@duck.com';
const TERMS_TEXT=[
  ['What this app is',[
    RECORD_ONLY]],
  ['This is a test (Beta) version',[
    'GazSafe is still being tested. It can have mistakes, stop working or lose records.',
    'Check every certificate carefully before you give it to anyone. You are responsible for what it says.',
    'Safety warnings are only a reminder, not advice. Their limits are not yet confirmed, and they do not catch every fault. No warning does not mean it is safe.',
    'Keep your own paper or manual records, and your own copies of PDFs, if necessary. Do not rely on this app as your only record.']],
  ['Where your records are kept',[
    'Your records are kept on this device. The app works with no signal.',
    'GazSafe is invite only: you need an invite key and an account. Dan can switch a key off, which locks the app; your records stay on your device and you can still download a backup.',
    'If you turn sync on, a copy of your customers, certificates, signatures, engineer and company details, logo and any forms you add is also kept online, in a database run for this test on Cloudflare in the European Union. It is sent over an encrypted (https) connection.',
    'Sync is not a backup. A deletion or a mistake on one device is copied to the others.']],
  ['Who can see them',[
    'Dan Lewis runs this test. He is able to read, copy and recover the records you sync, including your customers’ details. He will look only to fix a problem or to help you get records back. They are not sold or used for advertising.',
    'You remain responsible for your customers’ information under UK data protection law (GDPR). Only add it to this test if you are happy it can be handled this way.']],
  ['Problem reports',[
    'If the app hits an error it sends a short report: the error, the app version, the type of device and browser, and the screens used just before. Customer details are removed automatically before it is sent.',
    'Dan gets a phone alert when an engineer joins or reports a problem. The alert holds no names or details.']],
  ['Leaving',[
    'Sync & beta, Delete my online account removes your account and online copy. Records on your own devices stay there, and the app locks.',
    'Your certificate prefix stays reserved, so no one else can ever issue your numbers. It is kept with a scrambled form of your email address.',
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
function field(label,attrs){const i=el('input',attrs.type==='password'?{autocapitalize:'off',spellcheck:'false',...attrs}:attrs);return[labelled(label,i),i];}
/* one tick box that shows what is being typed in the password boxes */
function showPw(...fields){
  const c=el('input',{type:'checkbox'});c.onchange=()=>fields.forEach(f=>f[1].type=c.checked?'text':'password');
  return[el('label',{class:'chk'},c,'Show password'),c];
}

/* ---------- installing as an app ---------- */
let installEvent=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
window.addEventListener('appinstalled',()=>{installEvent=null;});
const isInstalled=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
/* which steps suit this device and browser. own = the new icon keeps its own records, so it needs signing in again */
function installAdvice(){
  const u=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1);
  const other=/Firefox|FxiOS|EdgiOS|OPiOS/.test(u),chrome=/Chrome|CriOS/.test(u)&&!/Edg|OPR|SamsungBrowser/.test(u);
  if(ios){
    const name=/iPad/.test(u)||/Macintosh/.test(u)?'iPad':'iPhone';
    return{title:'Add GazSafe to your Home Screen',own:true,steps:[
      /CriOS/.test(u)?'Tap the Share button at the right of the address bar.':other?'Tap your browser’s Share button. If you cannot find Add to Home Screen, open this page in Safari.':'Tap the Share button (a square with an arrow). On some '+name+'s, tap ••• first.',
      'Tap Add to Home Screen. If you see Open as Web App, leave it on.','Tap Add, close the browser and open the new GazSafe icon.']};
  }
  if(/Android/.test(u))return{title:'Add GazSafe to your Home screen',steps:['Tap the ⋮ menu.','Tap Install app, or Add to Home screen.','Open the new GazSafe icon.']};
  if(/Edg\//.test(u))return{title:'Put GazSafe on your desktop',steps:['Click the ••• menu at the top right.','Click Apps, then Install this site as an app.','Open GazSafe from its new icon.']};
  if(chrome)return{title:'Put GazSafe on your desktop',steps:['Click the ⋮ menu at the top right.','Click Cast, save and share, then Install page as app.','Open GazSafe from its new window or icon.']};
  if(/Macintosh/.test(u)&&/Safari/.test(u)&&!other)return{title:'Add GazSafe to your Dock',own:true,steps:['In the menu at the top of the screen, click File.','Click Add to Dock, then Add. (Needs macOS Sonoma 14 or newer.)','Open GazSafe from the Dock.']};
  return{title:'Install GazSafe',steps:['This browser cannot install GazSafe.','Open this page in Chrome, or Safari on a Mac or iPhone, and install it from there.']};
}
/* a sheet that waits: resolves with the button chosen, or '' if it is closed another way */
function ask(title,build){
  return new Promise(done=>{sheet(title,(sh,close)=>{
    let answer='';sh.parentNode._closed=()=>done(answer);
    build(sh,a=>{answer=a;close();});
  });});
}
/* used on the install sheet and in Help */
const WHY_INSTALL=[
  ['Your records are safer','On an iPhone, or in Safari on a Mac, the browser can delete what a website has saved if you do not visit it for 7 days of using Safari. A bookmark does not stop that. The installed app is not cleared this way.'],
  ['One tap to open','It has its own icon on your Home Screen, Dock or desktop.'],
  ['More room','It opens in its own window, with no address bar or tabs in the way.'],
  ['Fewer mistakes','You will not close it with your other tabs, or open it in a private window where nothing is kept.'],
  ['Still free','No app store. It updates itself, and works with no signal.']];
const whyList=()=>el('ul',{class:'steps'},...WHY_INSTALL.map(([h,t])=>el('li',{},el('b',{text:h+'. '}),t)));
const whyNote=()=>el('p',{class:'muted',text:'A bookmark only saves the web address. Take care: deleting the installed icon can delete the records in it, so keep sync on or download a backup.'});
function installSheet(){
  const a=installAdvice();
  return ask(a.title,(sh,pick)=>{
    const why=el('div',{class:'whybox hidden',id:'why'},whyList(),whyNote());
    const ask_=btn('Why install it, not just bookmark it?','whybtn',()=>{const shut=why.classList.toggle('hidden');ask_.setAttribute('aria-expanded',!shut);});
    ask_.setAttribute('aria-expanded','false');ask_.setAttribute('aria-controls','why');
    sh.append(ask_,why,el('ol',{class:'steps'},...a.steps.map(t=>el('li',{text:t}))));
    if(a.own)sh.append(el('p',{class:'warn',text:'The new icon starts empty. Open it, choose "I already have an account", sign in once more and sync.'}));
    sh.append(el('div',{class:'bar end'},
      installEvent?btn('Install now','primary',async()=>{const e=installEvent;installEvent=null;e.prompt();try{await e.userChoice;}catch(x){}pick('done');}):null,
      btn(installEvent?'Not now':'Done',installEvent?'':'primary',()=>pick('done'))));
  });
}
async function turnSyncOn(){ls.del('syncOff');await syncNow();banner();toast(syncText);}
/* ---------- the Sync & beta page ---------- */
let inviteCode='',authView='';
/* ---------- invite only ----------
   The app opens for a signed-in person whose account has a key. Once checked it works with no signal.
   A device signed in before keys existed stays open until it can reach the service and be told. */
const locked=()=>!signedIn()||ls.get('access')==='no';
function setAccess(ok){const was=locked();ls.set('access',ok?'1':'no');if(was!==locked())render();}
async function checkAccess(){
  if(!signedIn()||!navigator.onLine)return;
  try{setAccess((await api('/access',{})).access);}
  catch(e){if(e.status===401){await syncForget();ls.set('signedOut','1');render();}else if(!e.offline)console.warn('access',e);}
}
let lockView='';
function renderLock(root){
  const box=el('div',{class:'welcome lock'},el('h1',{text:'GazSafe PC is invite only'}));
  const back=()=>el('div',{class:'bar'},btn('Back','',()=>{lockView='';authView='';render();}));
  const keyForm=(title,intro,label,run)=>{
    const code=field('Invite key',{type:'text',value:inviteCode||ls.get('invite')||'',autocapitalize:'characters',autocomplete:'off',spellcheck:'false',id:'k_code'});
    return accountForm(title,intro,[code],label,async()=>{const k=code[1].value.trim().toUpperCase().replace(/\s+/g,'');if(!k)throw new Error('Type your invite key');await run(k);});
  };
  if(signedIn())box.append(keyForm('Your account needs a new invite key','You are signed in as '+(ls.get('email')||'')+'. Your records are still on this device. Type the key you were sent. You need a signal for this.','Unlock',async k=>{
      const r=await api('/access',{invite:k});if(!r.access)throw new Error('That key did not work');inviteCode='';ls.del('invite');toast('Unlocked');setAccess(true);scheduleSync(500);}),
    el('div',{class:'bar'},btn('Sign out','',async()=>{await syncForget(true);render();})));
  else if(authView==='new')box.append(joinCard(),back());
  else if(authView==='in')box.append(signInCard(),back());
  else if(lockView==='key')box.append(keyForm('Enter your invite key','You need a signal for this. You only do it once.','Check my key',async k=>{
      const r=await api('/key/status',{app:'gazsafe',key:k});
      if(r.state==='off')throw new Error('That invite key has been switched off.');
      if(r.state==='used')throw new Error('That key has already been used. If it was you, press Back and choose "I already have an account".');
      if(r.state!=='new')throw new Error('That invite key is not right.');
      inviteCode=k;lockView='who';render();}),back());
  else if(lockView==='who')box.append(el('section',{class:'card pad'},el('p',{},'Your key is good. '),authButtons()),back());
  else box.append(el('p',{text:'The first time, you need an invite key and a signal. After that it works with no signal.'}),layoutSwitch(),
    el('section',{class:'card pad'},el('div',{class:'authpick'},btn('I have an invite key','primary',()=>{lockView='key';render();}),btn('I already have an account','',()=>{authView='in';render();}))),
    el('p',{class:'muted'},'No key? Email '+BETA_CONTACT));
  /* nobody is kept away from their own records */
  if(customers.length||certs.length)box.append(el('p',{class:'muted'},'Records are saved on this device. ',btn('Download a backup of them','small',makeBackupDownload)));
  root.append(box);
}
function authButtons(){
  const pick=v=>()=>{authView=v;render();};
  return el('div',{class:'authpick'},btn('I already have an account','primary',pick('in')),btn('I don’t have an account yet','',pick('new')));
}
function renderSync(root,id){
  root.append(header('Sync & beta','Keep your phone and computer showing the same records'));
  const status=el('b',{'data-syncstatus':'1',text:syncText||(ls.get('lastSync')?'Last synced '+new Date(ls.get('lastSync')).toLocaleString('en-GB'):'Not synced yet')});
  const left=el('div',{class:'stack'}),right=el('div',{class:'stack'});
  const off=!!ls.get('syncOff');
  if(signedIn())left.append(card(off?'Sync is off on this device':'Sync is on',el('div',{class:'pad'},
      el('p',{},'Signed in as ',el('b',{text:ls.get('email')||''})),off?el('p',{text:'Nothing is sent or fetched until you turn it on.'}):el('p',{},status),
      off?null:el('p',{class:'muted',text:'It syncs by itself when you have a signal. Certificates made on this device have the letter '+settings.letter+'.'}),
      el('div',{class:'bar'},off?btn('Turn on sync','primary',async()=>{await turnSyncOn();render();}):btn('Sync now','primary',async()=>{await syncNow();toast(syncText);}),
        isInstalled()?null:btn('How to install','',installSheet),btn('Change password','',passwordSheet),btn('Sign out','',signOutSheet),btn('Delete my online account','danger',leaveSheet)))),
    card('Add your other device',el('div',{class:'pad'},el('ol',{class:'steps'},
      ...['On the other phone or computer, open the same web address and install the app.','Open it and agree to the notice.','Choose "I already have an account" and use the same email and password.'].map(t=>el('li',{text:t}))))));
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
  const code=field('Invite key',{type:'text',value:inviteCode||ls.get('invite')||'',autocapitalize:'characters',autocomplete:'off',spellcheck:'false',id:'j_code'});
  const u=defaultEngineer()||{};
  const name=field('Your name',{type:'text',value:u.full_name||'',autocomplete:'name',id:'j_name'});
  const biz=field('Business name',{type:'text',value:company.company_name||'',autocomplete:'organization',id:'j_biz'});
  const reg=field('Gas Safe registration number',{type:'text',value:company.gas_safe_reg_no||'',inputmode:'numeric',id:'j_reg'});
  const email=field('Email',{type:'email',autocomplete:'username',autocapitalize:'off',id:'j_email'});
  const p1=field('Choose a password (8 or more characters)',{type:'password',autocomplete:'new-password',id:'j_p1'});
  const p2=field('Type the password again',{type:'password',autocomplete:'new-password',id:'j_p2'});
  return accountForm('Create your account','Do this once, on your first device.',[code,name,biz,reg,email,p1,p2,showPw(p1,p2)],'Create my account',async()=>{
    const e=email[1].value.trim().toLowerCase();
    if(!code[1].value.trim())throw new Error('Type your invite key');
    if(!name[1].value.trim())throw new Error('Type your name');
    if(!reg[1].value.trim())throw new Error('Type your Gas Safe registration number. This test is for registered engineers only.');
    if(!emailOk(e))throw new Error('Type a real email address');
    if(p1[1].value.length<8)throw new Error('The password needs 8 or more characters');
    if(p1[1].value!==p2[1].value)throw new Error('The two passwords are not the same');
    const res=await api('/register',{invite:code[1].value.trim().toUpperCase(),email:e,name:name[1].value.trim(),business:biz[1].value.trim(),gasSafe:reg[1].value.trim(),pass:await derive(e,p1[1].value),terms:TERMS,label:deviceLabel(),letter:settings.letter,version:APP_VERSION});
    await joined(res,e,true);
  });
}
function signInCard(){
  const email=field('Email',{type:'email',autocomplete:'username',autocapitalize:'off',id:'s_email'});
  const pass=field('Password',{type:'password',autocomplete:'current-password',id:'s_pass'});
  return accountForm('Sign in','Use the email and password you signed up with. Forgotten your password? Email '+BETA_CONTACT+' and you will be given a new one.',[email,pass,showPw(pass)],'Sign in',async()=>{
    const e=email[1].value.trim().toLowerCase();
    if(!emailOk(e)||!pass[1].value)throw new Error('Type your email and password');
    const res=await api('/login',{email:e,pass:await derive(e,pass[1].value),invite:inviteCode||undefined,label:deviceLabel(),letter:settings.letter,version:APP_VERSION});
    await joined(res,e,false);
  });
}
/* signed in: ask about syncing, then say how to install, then set the app up */
async function joined(res,email,isNew){
  ls.set('syncOff','1');   /* nothing moves until they have said yes */
  ls.set('access',res.access===false?'no':'1');
  await startSession(res,email);ls.del('invite');inviteCode='';authView='';lockView='';
  if(isNew&&!customers.length&&!certs.length)ls.del('welcomed');
  await render();
  if(locked())return;   /* signed in, but a key is still needed */
  const yes=await ask('You are signed in. Sync this device?',(sh,pick)=>sh.append(
    el('p',{text:isNew?'A copy of your records is kept online, so your phone and computer show the same thing.':'Your records are copied from your account to this device, and anything already here is added to your account.'}),
    el('div',{class:'bar end'},btn('Not now','',()=>pick('')),btn('Sync now','primary',()=>pick('yes')))));
  if(yes){toast('Syncing…');await turnSyncOn();}else{setSyncStatus('Sync is off');toast('Sync is off. Turn it on under Sync & beta.');}
  if(!isInstalled())await installSheet();
  if(isNew&&!company.company_name&&!users.length){go('company');toast('Add your business and engineer details');}else go('dashboard');
}
function passwordSheet(){
  sheet('Change password',(sh,close)=>{
    const old=field('Current password',{type:'password',autocomplete:'current-password'}),p=field('New password (8 or more characters)',{type:'password',autocomplete:'new-password'});
    sh.append(old[0],p[0],showPw(old,p)[0],el('div',{class:'bar end'},btn('Cancel','',close),btn('Change','primary',async()=>{
      if(p[1].value.length<8)return toast('The new password needs 8 or more characters',true);
      try{const e=ls.get('email');await api('/password',{old:await derive(e,old[1].value),pass:await derive(e,p[1].value)});close();toast('Password changed');}catch(x){toast(x.message,true);}
    })));
  });
}
async function signOutSheet(){
  if(!await confirmX('Sign out? The records stay on this device, but you need a signal and your password to open GazSafe again.','Sign out'))return;
  await syncNow();await syncForget(true);toast('Signed out');lockView='';render();
}
function leaveSheet(){
  sheet('Delete my online account',(sh,close)=>{
    const p=field('Your password',{type:'password',autocomplete:'current-password'});
    sh.append(el('p',{text:'This removes your account and the online copy of your records for good. Records already on your devices stay there, but GazSafe locks and you would need a new invite key.'}),p[0],showPw(p)[0],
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
