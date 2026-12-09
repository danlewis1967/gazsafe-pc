"use strict";
/* The screens: dashboard, customers, certificates, blank forms, company, import and backup. */
const NAV=[['dashboard','dash','Dashboard'],['customers','users','Customers'],['certificates','cert','Certificates'],['reminders','bell','Reminders'],['forms','forms','Blank forms'],['company','co','Company & engineer'],['data','imp','Import & backup'],['sync','sync','Sync & beta'],['help','help','Help']];
const route=()=>{const p=location.hash.replace(/^#\/?/,'').split('/');return{page:p[0]||'dashboard',id:p[1]};};
const go=h=>{if(location.hash==='#/'+h)render();else location.hash='#/'+h;};
let logoUrl=null,logoFor=null,leaveGuard=null;
function companyLogoUrl(){
  if(company.logo!==logoFor){if(logoUrl)URL.revokeObjectURL(logoUrl);logoFor=company.logo;logoUrl=company.logo&&company.logo.length?URL.createObjectURL(new Blob([company.logo],{type:company.logo_mime||'image/png'})):null;}
  return logoUrl;
}
function renderTabs(s,page){
  s.className='tabs';
  const active=page==='certificate'?'certificates':page,main=['dashboard','customers','certificates','reminders'],short={dashboard:'Home',certificates:'Certificates'};
  main.forEach(k=>{const[,i,t]=NAV.find(n=>n[0]===k);const a=el('a',{href:'#/'+k,class:k===active?'on':''},icon(i,22),el('span',{text:short[k]||t}));if(k===active)a.setAttribute('aria-current','page');s.append(a);});
  const more=el('button',{type:'button',class:'more'+(main.includes(active)?'':' on')},icon('forms',22),el('span',{text:'More'}));
  more.onclick=()=>sheet('More',(sh,close)=>{
    const list=el('div',{class:'picklist'});
    NAV.filter(n=>!main.includes(n[0])).forEach(([k,i,t])=>{const b=el('button',{type:'button'},icon(i,20),el('span',{text:t}));b.onclick=()=>{close();go(k);};list.append(b);});
    sh.append(list,signedIn()?el('p',{class:'muted','data-syncstatus':'1',text:syncText}):'',el('p',{class:'muted',text:'GazSafe PC · Version '+APP_VERSION+' · '+APP_BUILT}),el('div',{class:'bar end'},btn('Close','',close)));
  });
  s.append(more);
}
function renderSide(page){
  const s=$('#side');s.textContent='';
  if(isMobile())return renderTabs(s,page);
  const compact=page==='certificate';s.className=compact?'compact':'';
  const url=companyLogoUrl(),u=defaultEngineer();
  if(!compact){
    if(url)s.append(el('div',{class:'logo'},el('img',{src:url,alt:'Company logo'})));
    s.append(el('div',{class:'coname',text:company.company_name||'GazSafe PC'}));
    s.append(el('div',{class:'coeng',text:u?u.full_name:''}));
  }
  const active=compact?'certificates':page;
  NAV.forEach(([k,i,t])=>{const a=el('a',{href:'#/'+k,class:k===active?'on':'',title:t,'aria-label':t},icon(i,20),compact?null:el('span',{text:t}));if(k===active)a.setAttribute('aria-current','page');s.append(a);});
  if(!compact)s.append(el('div',{class:'ver'},el('div',{text:'GazSafe PC · Version '+APP_VERSION}),el('div',{text:APP_BUILT}),el('div',{text:navigator.onLine?'Works offline':'Offline now - all still works'}),el('div',{'data-syncstatus':'1',text:syncText}),el('div',{class:'beta',text:'BETA test version'})));
  else s.append(el('div',{class:'ver',text:'v'+APP_VERSION}));
}
function banner(){
  const b=$('#banner');b.textContent='';let msg='',act=null;
  const last=ls.get('lastBackup'),old=!last||(Date.now()-new Date(last))>14*864e5;
  if(!updateReady&&ls.get('signedOut')&&!signedIn()){msg='Sync is off: please sign in again.';act=btn('Sign in','primary',()=>{authView='in';if(route().page==='sync')render();else go('sync');});}
  else if(updateReady){msg='A new version has been downloaded.';act=btn('Reload now','primary',async()=>{await saveCertNow();location.reload();});}
  else if(folder.dir&&!folder.ok){msg='Saving to "'+folder.dir.name+'" is paused until you allow it.';act=btn('Allow saving','primary',reconnectFolder);}
  else if(!folder.dir&&folder.canUse&&!isMobile()&&(customers.length||certs.length)){msg='Choose a folder on this computer for your PDFs and automatic backups.';act=btn('Choose folder','primary',chooseFolder,'folder');}
  else if(!folder.canUse&&customers.length&&old){msg='This browser cannot save into a folder. Download a backup now and then.';act=btn('Download backup','primary',makeBackupDownload);}
  b.className=msg?'':'hidden';if(msg)b.append(el('span',{text:msg}),act);
}
let rendering=0;
async function render(){
  const seq=++rendering,{page,id}=route();
  const root=$('#main');
  if(page!=='cert'&&live){if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();await saveCertNow();live=null;await loadAll();}
  if(seq!==rendering)return;
  const name=page==='cert'?'certificate':page==='join'?'sync':page;
  if(page!=='forms')formsView=null;
  if(page==='join'&&id){inviteCode=decodeURIComponent(id);ls.set('invite',inviteCode);}
  document.body.classList.toggle('locked',locked());
  if(locked()){
    if(live){await saveCertNow();live=null;await loadAll();if(seq!==rendering)return;}
    $('#banner').className='hidden';root.className='lockpage';root.textContent='';return renderLock(root);
  }
  renderSide(name);banner();root.className=name;
  if(page==='cert')return renderEntry(root,+id);
  root.textContent='';
  ({dashboard:renderDashboard,customers:renderCustomers,certificates:renderCertificates,reminders:renderReminders,forms:renderForms,company:renderCompany,data:renderData,help:renderHelp,sync:renderSync,join:renderSync}[page]||renderDashboard)(root,id);
}

/* ---------- shared pieces ---------- */
function header(title,sub,...right){return el('header',{class:'pagehead'},el('div',{},el('h1',{text:title}),sub?el('p',{text:sub}):null),el('div',{class:'bar'},...right));}
function card(title,...kids){const s=el('section',{class:'card'});if(title)s.append(el('div',{class:'cardhead'},el('h2',{text:title})));s.append(...kids.filter(Boolean));return s;}
function badge(d,draft){return el('span',{class:'badge '+d.cls,text:draft&&d.cls!=='draft'?'Draft · '+d.text:d.text});}
function searchBox(ph,value,on){const i=el('input',{type:'search',placeholder:ph,'aria-label':ph,value:value||'',autocomplete:'off',spellcheck:'false','data-search':'1'});i.oninput=()=>on(i.value);return el('label',{class:'search'},icon('search',16),i);}
function chipsRow(list,current,pick){const r=el('div',{class:'chips'});list.forEach(([k,t])=>{const b=el('button',{type:'button',class:'chip'+(k===current?' on':''),text:t,'aria-pressed':k===current});b.onclick=()=>pick(k);r.append(b);});return r;}
const sortState={};
/* sortable table. cols: {h, v(row)->sort value, c(row)->cell content, cls} */
function table(key,cols,rows,opts){
  opts=opts||{};const st=sortState[key]||(sortState[key]={i:opts.sort||0,d:opts.dir||1});
  const wrap=el('div',{class:'tablewrap'}),t=el('table',{class:'data'}),head=el('tr'),body=el('tbody');
  const draw=()=>{
    head.textContent='';body.textContent='';
    cols.forEach((c,i)=>{const th=el('th',{class:c.cls||''});if(c.v){const b=el('button',{type:'button',text:c.h+(st.i===i?(st.d>0?' ▲':' ▼'):'')});b.onclick=()=>{st.d=st.i===i?-st.d:1;st.i=i;draw();head.children[i].querySelector('button').focus();};th.append(b);th.setAttribute('aria-sort',st.i===i?(st.d>0?'ascending':'descending'):'none');}else th.textContent=c.h;head.append(th);});
    const v=cols[st.i]&&cols[st.i].v;
    const sorted=v?rows.slice().sort((a,b)=>{const x=v(a),y=v(b);return st.d*(typeof x==='number'?x-y:String(x).localeCompare(String(y),'en-GB',{numeric:true,sensitivity:'base'}));}):rows;
    const max=opts.max||400;
    sorted.slice(0,max).forEach(r=>{
      const tr=el('tr',{class:opts.selected&&opts.selected(r)?'sel':''});
      cols.forEach(c=>{const x=c.c(r);tr.append(el('td',{class:c.cls||'','data-label':c.h},x));});
      if(opts.open){tr.tabIndex=0;tr.onclick=e=>{if(!e.target.closest('button,a'))opts.open(r);};
        tr.onkeydown=e=>{if(e.target!==tr)return;if(e.key==='Enter'){e.preventDefault();opts.open(r);}else if(e.key==='ArrowDown'&&tr.nextSibling){e.preventDefault();tr.nextSibling.focus();}else if(e.key==='ArrowUp'&&tr.previousSibling){e.preventDefault();tr.previousSibling.focus();}};}
      body.append(tr);
    });
    if(!sorted.length)body.append(el('tr',{},el('td',{class:'empty',colspan:cols.length,text:opts.empty||'Nothing to show'})));
    foot.textContent=sorted.length>max?'Showing the first '+max+' of '+sorted.length+'. Type in the search box to narrow the list.':sorted.length+' shown'+(opts.open?' · click a heading to sort · arrow keys move, Enter opens':'');
  };
  const foot=el('div',{class:'tablefoot'});
  t.append(el('thead',{},head),body);wrap.append(t);draw();
  return el('div',{},wrap,foot);
}

/* ---------- starting a certificate ---------- */
function newCertificate(o){
  o=o||{};const w={form:o.form||null,cust:o.cust||null,newCust:!!o.newCust,from:o.from||null,all:false,eng:null,date:'',useFrom:true};
  w.eng=w.from&&users.some(u=>u.id===w.from.engineer_id)?w.from.engineer_id:(defaultEngineer()||{}).id||null;
  const renew=!!o.from;
  getMeta().then(meta=>{
    sheet(renew?'Renew certificate':'New certificate',(sh,close)=>{
      const body=el('div');sh.append(body);
      const draw=()=>{
        body.textContent='';
        if(!w.form){
          const fill=forms.filter(f=>meta[f.file]),favs=favForms(),mine=fill.filter(f=>favs.includes(formKey(f)));
          const short=mine.length>0&&mine.length<fill.length,list=short&&!w.all?mine:fill;
          body.append(el('p',{class:'muted',text:'Step 1: choose a form.'+(!mine.length?' Tip: star the forms you use under Blank forms and only those will show here.':short&&!w.all?' Showing your favourites.':'')}));
          const g=el('div',{class:'picklist cols'});
          list.forEach(f=>{const b=el('button',{type:'button'},icon(short&&w.all&&mine.includes(f)?'star':'file'),el('span',{text:f.name}));b.onclick=()=>{w.form=f.file;draw();};g.append(b);});
          const more=short?btn(w.all?'Show favourites only':'Show all forms ('+fill.length+')','showall',()=>{w.all=!w.all;draw();body.querySelector('.showall').focus();},w.all?'star':'forms'):null;
          body.append(g,el('div',{class:'bar end'},more,btn('Cancel','',close)));g.firstChild&&g.firstChild.focus();return;
        }
        if(!w.cust&&!w.newCust&&!renew){
          body.append(el('p',{class:'muted',text:'Step 2: choose the customer.'}));
          const list=el('div',{class:'picklist'});let first=null;
          const s=searchBox('Search customers','',v=>fill(v));
          const fill=v=>{list.textContent='';const t=v.trim().toLowerCase();first=null;
            const rows=customers.filter(c=>c.active!==0&&(!t||[c.name,c.company,c.address,c.postcode,c.phone].join(' ').toLowerCase().includes(t)));
            rows.slice(0,50).forEach(c=>{const b=el('button',{type:'button'},el('b',{text:c.name}),el('span',{class:'muted',text:[oneLine(c.address),c.postcode].filter(Boolean).join(' · ')}));b.onclick=()=>{w.cust=c.id;draw();};list.append(b);first=first||b;});
            if(!rows.length)list.append(el('p',{class:'muted',text:'No matches'}));};
          s.querySelector('input').onkeydown=e=>{if(e.key==='Enter'&&first){e.preventDefault();first.click();}};
          body.append(s,list,el('div',{class:'bar end'},btn('Back','',()=>{w.form=null;draw();},'back'),btn('New customer: type their details on the form','',()=>{w.newCust=true;draw();},'plus')));
          fill('');s.querySelector('input').focus();return;
        }
        const f=forms.find(x=>x.file===w.form),c=customers.find(x=>x.id===w.cust);
        if(!renew&&w.cust)w.from=previousCert(w.cust,w.form);
        const sel=el('select',{id:'w_eng'});users.forEach(u=>sel.append(el('option',{value:u.id,text:u.full_name})));if(!users.length)sel.append(el('option',{value:'',text:'(no engineer set up)'}));sel.value=w.eng==null?'':String(w.eng);sel.onchange=()=>w.eng=sel.value?+sel.value:null;
        const dt=el('input',{type:'date',value:w.date,id:'w_date'});dt.onchange=()=>w.date=dt.value;
        body.append(el('div',{class:'kv'},el('b',{text:'Form: '}),f?f.name:w.form),el('div',{class:'kv'},el('b',{text:'Customer: '}),c?c.name:w.newCust?'New customer - type the details on the form':(w.from&&w.from.customer_name)||'(none)'));
        body.append(el('div',{class:'fields two'},labelled('Engineer',sel),labelled('Date (can be added later)',dt)),
          el('p',{class:'muted',text:'Certificate number: given and locked when you press Mark completed. Next one: '+nextCertNo(null,w.form)}));
        if(w.from&&(meta[w.form].auto.carry||[]).length){
          const cb=el('input',{type:'checkbox'});cb.checked=w.useFrom;cb.onchange=()=>w.useFrom=cb.checked;
          body.append(el('label',{class:'chk'},cb,'Carry across the appliances from '+(w.from.undated?'last time':certDate(w.from))+' (readings and results start blank)'));
        }else if(w.from)body.append(el('p',{class:'muted',text:'Your details and the customer are filled in. This form starts with its other boxes blank.'}));
        if(!users.length)body.append(el('p',{class:'warn',text:'Add your engineer details under Company & engineer so they fill in by themselves.'}));
        const make=btn(renew?'Create renewed certificate':'Create certificate','primary',async()=>{
          make.disabled=true;
          try{const id=await createCert({...w,from:w.useFrom?w.from:null});close();go('cert/'+id);}catch(e){console.error(e);toast('Could not create it: '+e.message,true);make.disabled=false;}
        },'check');
        body.append(el('div',{class:'bar end'},btn('Cancel','',close),make));make.focus();
      };
      draw();
    },true);
  });
}
function labelled(text,control){return el('label',{class:'f'},el('span',{text}),control);}
async function renewCert(c){
  const meta=(await getMeta())[c.form_file];
  if(!meta||!forms.some(f=>f.file===c.form_file)){toast('The blank form for this certificate is missing - restore it under Blank forms',true);return;}
  newCertificate({form:c.form_file,cust:customers.some(x=>x.id===c.customer_id)?c.customer_id:null,from:c});
}
/* where this certificate's PDF was saved, if we can tell */
async function savedPlace(c){
  const canOpen='showOpenFilePicker' in window;
  if(!folder.dir)return{text:'Any PDF you saved to your Downloads folder is not removed.',start:canOpen?'downloads':null};
  let start=folder.dir,where=folder.dir.name;
  if(folder.ok)try{const d=await(await folder.dir.getDirectoryHandle('Certificates')).getDirectoryHandle(customerFolder(c));start=d;where+=' / Certificates / '+customerFolder(c);}catch(e){if(e.name!=='NotFoundError')console.warn(e);}
  return{text:'PDFs already saved are not removed. Look in: '+where,start:canOpen?start:null};
}
async function openPlace(start){
  try{
    const[h]=await window.showOpenFilePicker({startIn:start,types:[{description:'PDF',accept:{'application/pdf':['.pdf']}}]});
    const f=await h.getFile();showPdf(new Uint8Array(await f.arrayBuffer()),f.name);
  }catch(e){if(e.name!=='AbortError'){console.error(e);toast('Could not open that location: '+e.message,true);}}
}
async function deleteCert(c){
  if(isIssued(c)){toast('A completed certificate cannot be deleted. Open it and choose Void.',true);return false;}
  const place=await savedPlace(c);
  const yes=await new Promise(res=>{let done=false;sheet('Please confirm',(sh,close)=>{
    sh.append(el('p',{text:'Delete certificate '+certLabel(c)+' for '+(c.customer_name||'(no customer)')+'? This cannot be undone.'}),el('p',{class:'muted',text:place.text}));
    const cancel=btn('Cancel','',()=>close());
    sh.append(el('div',{class:'bar end'},place.start?btn('Open saved location','',()=>openPlace(place.start),'folder'):null,cancel,btn('Delete','danger solid',()=>{done=true;close();})));
    sh.parentNode._closed=()=>res(done);cancel.focus();
  });});
  if(!yes)return false;
  if(live&&live.cert.id===c.id){clearTimeout(saveT);live=null;}
  await del('certs',c.id);await loadAll();toast('Certificate deleted');return true;
}

/* ---------- DASHBOARD ---------- */
let dashFilter='all';
/* first start: nothing in the app yet and no choice made */
const needsWelcome=()=>!ls.get('welcomed')&&!customers.length&&!certs.length;
function renderWelcome(root){
  const choice=(ic,title,text,button,cls,fn)=>el('section',{class:'card pad choice'},icon(ic,28),el('h2',{text:title}),el('p',{class:'muted',text}),btn(button,cls,fn));
  root.append(el('div',{class:'welcome'},el('h1',{text:'Welcome to GazSafe PC'}),el('p',{text:'How would you like to start? Your records are kept on this '+(isMobile()?'phone':'computer')+'.'}),layoutSwitch(),
    el('div',{class:'choices'},
      choice('imp','Import now','Use a GazSafe backup file, an EasyInvoice backup, a CSV spreadsheet or a vCard. You see what is in it before anything is added.','Choose a file to import','primary',()=>importFlow()),
      choice('users','Start with a blank address book','Add customers as you go. You can still import later, under Import & backup.','Start blank','',()=>{ls.set('welcomed','1');render();}))));
}
function renderDashboard(root){
  if(needsWelcome())return renderWelcome(root);
  ls.set('welcomed','1');
  root.append(header('Dashboard',new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),
    btn('Add customer','',()=>go('customers/new'),'plus'),btn('New certificate','primary',()=>newCertificate(),'plus')));
  root.append(layoutSwitch());
  if(!customers.length&&!certs.length){
    root.append(card('Getting started',el('div',{class:'pad'},el('ol',{class:'steps'},
      el('li',{},el('b',{text:'Bring your data across. '}),'Restore a GazSafe backup file. Or import an EasyInvoice backup, CSV or vCard.'),
      el('li',{},el('b',{text:'Choose a folder '}),'for your PDFs and automatic backups.'),
      el('li',{},el('b',{text:'Check your company, engineer and logo '}),'so they fill in on every form.')),
      el('div',{class:'bar'},btn('Restore or import a file','primary',()=>importFlow(),'imp'),folder.canUse?btn(folder.dir?'Folder: '+folder.dir.name:'Choose folder','',chooseFolder,'folder'):null,btn('Company & engineer','',()=>go('company'),'co')))));
  }
  const waiting=toRemind().length;
  if(waiting)root.append(el('div',{class:'notice',role:'status'},icon('bell'),el('span',{text:waiting+(waiting===1?' reminder is':' reminders are')+' waiting to be sent.'}),btn('See reminders','primary',()=>go('reminders'))));
  const due=dueList(),over=due.filter(c=>dueInfo(c).days<0),d30=due.filter(c=>{const d=dueInfo(c).days;return d>=0&&d<=30;}),d60=due.filter(c=>{const d=dueInfo(c).days;return d>30&&d<=60;}),drafts=certs.filter(c=>!isIssued(c));
  const stat=(t,n,sub,cls,fn)=>{const b=el('button',{type:'button',class:'stat '+cls},el('span',{class:'t',text:t}),el('span',{class:'n',text:n}),el('span',{class:'s',text:sub}));b.onclick=fn;return b;};
  const set=f=>()=>{dashFilter=f;render();};
  root.append(el('div',{class:'stats'},
    stat('Overdue',over.length,over.length?'Oldest: '+(-dueInfo(over[0]).days)+' days':'Nothing overdue',over.length?'over':'',set('over')),
    stat('Due in 30 days',d30.length,'Book these now',d30.length?'soon':'',set('30')),
    stat('Due in 31–60 days',d60.length,'Coming up','',set('60')),
    stat('Drafts to finish',drafts.length,'Not yet marked completed','',()=>{certFilter='draft';go('certificates');})));
  const rows={all:[...over,...d30,...d60],over,'30':d30,'60':d60}[dashFilter];
  const tbl=card(null,el('div',{class:'cardhead'},el('h2',{text:'Certificates due and overdue'}),chipsRow([['all','All due'],['over','Overdue'],['30','Next 30 days'],['60','31–60 days']],dashFilter,k=>set(k)())),
    table('due',[
      {h:'Customer',v:c=>c.customer_name||'',c:c=>el('b',{text:c.customer_name||'(no customer)'})},
      {h:'Postcode',v:c=>(customers.find(x=>x.id===c.customer_id)||{}).postcode||'',c:c=>(customers.find(x=>x.id===c.customer_id)||{}).postcode||''},
      {h:'Form',v:c=>c.form_name||'',c:c=>c.form_name||''},{h:'Cert. no.',v:c=>c.cert_no||'',c:c=>certLabel(c),cls:'nw'},
      {h:'Due',v:c=>c.next_due,c:c=>fmtD(c.next_due),cls:'nw'},{h:'Status',v:c=>dueInfo(c).days,c:c=>badge(dueInfo(c)),cls:'nw'},
      {h:'',c:c=>btn('Renew','small',()=>c.manual?newCertificate({cust:c.customer_id}):renewCert(c),'renew'),cls:'act'}],rows,{sort:4,open:c=>go(c.manual?'customers/'+c.customer_id:'cert/'+c.id),empty:certs.length?'Nothing due in the next 60 days':'No certificates yet'}));
  const recent=el('div',{class:'rows'});
  certs.slice(0,6).forEach(c=>{const a=el('a',{href:'#/cert/'+c.id},el('span',{},el('b',{text:c.customer_name||'(no customer)'}),el('small',{text:[c.form_name,certLabel(c)].filter(Boolean).join(' · ')})),el('span',{class:'badge '+statusCls(c),text:statusText(c)}));recent.append(a);});
  if(!certs.length)recent.append(el('p',{class:'muted pad',text:'No certificates yet.'}));
  const last=ls.get('lastBackup');
  const files=card('Your files',el('div',{class:'pad'},
    el('div',{class:'kv'},icon('folder'),' ',folder.dir?folder.dir.name+(folder.ok?'':' (paused)'):folder.canUse?'No folder chosen yet':'This browser saves to Downloads'),
    el('p',{class:'muted',text:'PDFs are saved in one folder per customer. Last backup: '+(last?new Date(last).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'never')}),
    el('div',{class:'bar'},folder.dir&&folder.ok?btn('Back up now','',async()=>{await writeData();toast('Backup written to your folder');render();}):btn('Download backup','',async()=>{await makeBackupDownload();render();}),folder.canUse?btn(folder.dir?'Change folder':'Choose folder','',chooseFolder):null,btn('Back up to the cloud','',cloudHelp,'folder'))));
  root.append(el('div',{class:'split wide-left'},tbl,el('div',{class:'stack'},card('Recent certificates',recent),card('Last year\u2019s certificate',el('div',{class:'pad'},el('p',{class:'muted',text:'Bringing in certificates made outside GazSafe is coming soon. Your own GazSafe certificates already renew with their appliances filled in.'}),el('div',{class:'bar'},comingSoon('Coming soon')))),files)));
  if(isMobile())root.append(el('p',{class:'muted',text:'GazSafe PC · Version '+APP_VERSION}));
}

/* ---------- REMINDERS ---------- */
/* Nothing is sent by the app: it writes the email and your own email program sends it. */
const remindDays=()=>+ls.get('remindDays')||30;
const remindKey=d=>d.form_file+'|'+d.next_due;
const custOf=d=>customers.find(c=>c.id===d.customer_id);
const remindList=()=>dueList().filter(d=>custOf(d)&&dueInfo(d).days<=remindDays());
const remindedOn=d=>((custOf(d)||{}).reminded||{})[remindKey(d)]||'';
const toRemind=()=>remindList().filter(d=>!remindedOn(d));
const myEmail=()=>(company.email||(defaultEngineer()||{}).email||'').trim();
const jobWord=d=>/safety/i.test(d.form_name)?'gas safety check':/servic/i.test(d.form_name)?'gas appliance service':'next visit ('+d.form_name+')';
const placeOf=c=>[c.job_address||c.address,c.job_address?c.job_postcode:c.postcode].filter(Boolean).join(', ').replace(/\s*\n\s*/g,', ');
function reminderText(d,toMe){
  const c=custOf(d),u=defaultEngineer(),late=dueInfo(d).days<0,place=placeOf(c),due=fmtD(d.next_due),tel=company.phone||(u&&u.phone)||'';
  if(toMe)return{to:myEmail(),cc:'',subject:'Reminder: '+c.name+' - '+jobWord(d)+(late?' was due ':' due ')+due,
    body:[c.name+(c.company?' ('+c.company+')':''),place,'Phone: '+(c.phone||'not recorded'),'Email: '+(c.email||'not recorded'),'',d.form_name+(d.cert_no?' '+d.cert_no:''),'Last issued: '+fmtD(d.date),(late?'Was due: ':'Due: ')+due].join('\n')};
  return{to:(c.email||'').trim(),cc:myEmail(),subject:'Your '+jobWord(d)+(late?' was due on ':' is due on ')+due,
    body:['Dear '+(c.contact_name||c.name)+',','','Our records show that the '+jobWord(d)+(place?' for '+place:'')+(late?' was due on ':' is due on ')+due+'.'+(d.date?' The last one was on '+fmtD(d.date)+'.':''),'','Please reply to this email'+(tel?' or call '+tel:'')+' to arrange a visit.','','Kind regards,',...[u&&u.full_name,company.company_name,company.gas_safe_reg_no?'Gas Safe Register no. '+company.gas_safe_reg_no:''].filter(Boolean)].join('\n')};
}
const mailtoUrl=m=>'mailto:'+encodeURIComponent(m.to).replace(/%40/g,'@')+'?'+[m.cc?'cc='+encodeURIComponent(m.cc):'','subject='+encodeURIComponent(m.subject),'body='+encodeURIComponent(m.body.replace(/\n/g,'\r\n'))].filter(Boolean).join('&');
async function markReminded(d,on){const c=custOf(d);c.reminded={...(c.reminded||{})};if(on)c.reminded[remindKey(d)]=today();else delete c.reminded[remindKey(d)];await put('customers',c);await loadAll();}
function reminderSheet(d,toMe){
  const m=reminderText(d,toMe);
  sheet(toMe?'Reminder to yourself':'Reminder to '+custOf(d).name,(sh,close)=>{
    const to=el('input',{type:'email',value:m.to}),cc=el('input',{type:'email',value:m.cc}),subject=el('input',{type:'text',value:m.subject}),body=el('textarea',{rows:12});body.value=m.body;
    const now=()=>({to:to.value.trim(),cc:cc.value.trim(),subject:subject.value,body:body.value});
    sh.append(labelled('To',to),...(toMe?[]:[labelled('Copy to you',cc)]),labelled('Subject',subject),labelled('Message (you can change it)',body));
    if(!myEmail())sh.append(el('p',{class:'warn',text:'Add your email address under Company & engineer so reminders can copy you in.'}));
    sh.append(el('p',{class:'muted',text:'This opens in your email program. Nothing is sent until you press Send there.'}),
      el('div',{class:'bar end'},btn('Cancel','',close),
        btn('Copy text','',async()=>{try{await navigator.clipboard.writeText('To: '+now().to+'\nSubject: '+now().subject+'\n\n'+now().body);toast('Copied');}catch(e){toast('Could not copy. Select the text instead.',true);}}),
        btn('Open in email','primary',async()=>{const x=now();if(!x.to){toast('Add an email address in the To box',true);return;}location.href=mailtoUrl(x);if(!toMe)await markReminded(d,true);close();render();})));
  });
}
function renderReminders(root){
  const rows=remindList();
  const pick=el('select',{'aria-label':'How far ahead'});[14,30,45,60].forEach(n=>pick.append(el('option',{value:n,text:'Due within '+n+' days, and overdue'})));pick.value=remindDays();
  pick.onchange=()=>{ls.set('remindDays',pick.value);render();};
  const canNote='Notification' in window;
  root.append(header('Reminders',toRemind().length+' waiting to be sent',pick,
    canNote&&Notification.permission!=='granted'?btn('Turn on pop-up notices','',async()=>{if(await Notification.requestPermission()==='granted'){ls.del('notified');notifyDue();toast('Pop-up notices are on');}else toast('Pop-ups were not allowed by the browser',true);render();},'bell'):null));
  root.append(card(null,table('remind',[
    {h:'Customer',v:d=>d.customer_name||'',c:d=>el('span',{},el('b',{text:d.customer_name}),el('small',{class:'muted block',text:custOf(d).email||'No email address'}))},
    {h:'For',v:d=>d.form_name,c:d=>d.form_name},{h:'Last issued',v:d=>d.date||'',c:d=>certDate(d),cls:'nw'},
    {h:'Due',v:d=>d.next_due,c:d=>badge(dueInfo(d)),cls:'nw'},
    {h:'Reminder',v:d=>remindedOn(d),c:d=>remindedOn(d)?el('span',{},'Prepared '+fmtD(remindedOn(d))+' ',Object.assign(el('button',{type:'button',class:'link',text:'Undo'}),{onclick:async()=>{await markReminded(d,false);render();}})):'Not yet',cls:'nw'},
    {h:'',c:d=>el('span',{class:'bar tight'},custOf(d).email?btn('Email customer','small primary',()=>reminderSheet(d)):btn('Add email','small',()=>{editing=d.customer_id;go('customers/'+d.customer_id);}),btn('Email me','small',()=>reminderSheet(d,true))),cls:'act'}
  ],rows,{sort:3,empty:'Nobody is due in this period'})),
  el('p',{class:'muted',text:'Due dates are 12 months from the last issue date. The app can only tell you when it is open.'}));
}
/* one pop-up a day, when the app is opened, if you have turned them on */
function notifyDue(){
  const n=toRemind().length;
  if(!n||!('Notification' in window)||Notification.permission!=='granted'||ls.get('notified')===today())return;
  try{const note=new Notification('GazSafe PC',{body:n+(n===1?' reminder is':' reminders are')+' waiting to be sent.'});note.onclick=()=>{window.focus();go('reminders');};ls.set('notified',today());}catch(e){}
}

/* ---------- CUSTOMERS ---------- */
let custQ='',custShow='active';
const CF=[['Customer / landlord',[['name','Name *'],['company','Company'],['contact_name','Contact / invoice name'],['address','Address','area'],['postcode','Postcode'],['phone','Phone','tel'],['email','Email','email'],['landlord_agent','Landlord / agent (if there is one)']]],
  ['Job address (if different)',[['job_name','Name'],['job_address','Address','area'],['job_postcode','Postcode'],['job_phone','Phone','tel']]],
  ['Account and notes',[['account_ref','Account ref.'],['notes','Notes','area'],['last_issue','Last issue date (if not made in this app)','date']]]];
function renderCustomers(root,id){
  const sel=id&&id!=='new'?customers.find(c=>c.id===+id):null;
  const active=customers.filter(c=>c.active!==0).length;
  const list=el('div');
  const alone=isMobile()&&(id==='new'||sel);
  if(!alone)root.append(header('Customers',active+' active',searchBox('Search name, address, postcode, phone',custQ,v=>{custQ=v;draw();}),btn('Import','',()=>importFlow(),'imp'),btn('Find duplicates','',duplicatesSheet,'merge'),btn('Add customer','primary',()=>go('customers/new'),'plus')));
  const lastFor=new Map(),dueFor=new Map();
  certs.forEach(c=>{if(c.customer_id&&!c.undated&&(c.date||'')>(lastFor.get(c.customer_id)||''))lastFor.set(c.customer_id,c.date);});
  dueList().forEach(c=>{if(c.customer_id&&!dueFor.has(c.customer_id))dueFor.set(c.customer_id,c);});
  const draw=()=>{
    const t=custQ.trim().toLowerCase();
    const rows=customers.filter(c=>(custShow==='all'||(custShow==='archived'?c.active===0:c.active!==0))&&(!t||[c.name,c.company,c.contact_name,c.address,c.postcode,c.phone,c.email,c.landlord_agent,c.account_ref,c.notes,c.job_address,c.job_postcode].join(' ').toLowerCase().includes(t)));
    list.textContent='';
    list.append(card(null,el('div',{class:'cardhead'},el('h2',{text:'Customer list'}),chipsRow([['active','Active ('+active+')'],['archived','Archived ('+(customers.length-active)+')'],['all','All']],custShow,k=>{custShow=k;draw();})),
      table('cust',[
        {h:'Name',v:c=>c.name||'',c:c=>el('b',{text:c.name+(c.active===0?' (archived)':'')})},
        {h:'Address',v:c=>oneLine(c.address),c:c=>oneLine(c.address)},{h:'Postcode',v:c=>c.postcode||'',c:c=>c.postcode||'',cls:'nw'},
        {h:'Phone',v:c=>c.phone||'',c:c=>c.phone||'',cls:'nw'},
        {h:'Last certificate',v:c=>lastFor.get(c.id)||'',c:c=>fmtD(lastFor.get(c.id))||'—',cls:'nw'},
        {h:'Next due',v:c=>(dueFor.get(c.id)||{}).next_due||'9999',c:c=>{const d=dueFor.get(c.id);return d?el('span',{class:'badge '+dueInfo(d).cls,text:fmtD(d.next_due)}):'—';},cls:'nw'}
      ],rows,{open:c=>go('customers/'+c.id),selected:c=>sel&&c.id===sel.id,empty:customers.length?'No matches':'No customers yet. Add one, or import under Import & backup.'})));
  };
  draw();
  const panel=id==='new'?customerForm(null):sel?(editing===sel.id?customerForm(sel):customerDetail(sel)):null;
  root.append(alone?panel:panel?el('div',{class:'split cust'},list,panel):list);
  if(panel&&(id==='new'||editing)){const i=panel.querySelector('input');if(i)i.focus();}
}
let editing=null;
function customerDetail(c){
  const kv=(k,v)=>v?el('div',{class:'dl'},el('span',{text:k}),el('span',{text:v})):null;
  const hist=el('div',{class:'rows'});
  const mine=certs.filter(x=>x.customer_id===c.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  mine.forEach(x=>hist.append(el('div',{},el('span',{},el('b',{text:x.form_name}),el('small',{text:[certLabel(x),certDate(x),statusText(x)].filter(Boolean).join(' · ')})),el('span',{class:'bar tight'},btn('Open','small',()=>go('cert/'+x.id)),btn('Renew','small',()=>renewCert(x))))));
  if(!mine.length)hist.append(el('p',{class:'muted',text:'No certificates yet.'}));
  const mail=c.email?el('a',{class:'btn small',href:'mailto:'+c.email,text:'Email'}):null;
  return el('section',{class:'card pad detail'},
    el('div',{class:'detailhead'},el('h2',{text:c.name}),btn('','icon',()=>go('customers'),'x')),
    kv('Company',c.company),kv('Contact',c.contact_name),kv('Address',[c.address,c.postcode].filter(Boolean).join('\n')),kv('Phone',c.phone),kv('Email',c.email),kv('Landlord / agent',c.landlord_agent),
    kv('Job address',c.job_address||c.job_postcode?[c.job_name,c.job_address,c.job_postcode,c.job_phone].filter(Boolean).join('\n'):'Same as above'),kv('Account ref.',c.account_ref),kv('Last issue date',fmtD(c.last_issue)),kv('Notes',c.notes),mail,
    el('div',{class:'bar'},btn('Create form for this customer','primary wide',()=>newCertificate({cust:c.id}),'plus')),
    el('div',{class:'bar'},btn('Edit','',()=>{editing=c.id;render();},'edit'),
      btn('Merge with…','',()=>pickMergePartner(c),'merge'),
      btn(c.active===0?'Restore':'Archive','',async()=>{c.active=c.active===0?1:0;await put('customers',c);await loadAll();toast(c.active?'Customer restored':'Customer archived');render();}),
      btn('Delete','danger',async()=>{if(!await confirmX('Permanently delete "'+c.name+'"? This cannot be undone. Archive keeps them but hides them. Their certificates are kept.','Delete',true))return;await del('customers',c.id);await loadAll();toast('Customer deleted');go('customers');},'trash')),
    customerScansSection(c),customerPhotoSection(c),el('h3',{text:'Certificates'}),hist,
    el('p',{class:'muted',text:'Customer no. '+c.id+(c.date_added?' · added '+fmtD(c.date_added):'')}));
}
function customerForm(c){
  const form=el('form',{class:'card pad detail',novalidate:''});const inputs={};
  form.append(el('div',{class:'detailhead'},el('h2',{text:c?'Edit customer':'New customer'})));
  CF.forEach(([title,list],gi)=>{
    form.append(el('h3',{text:title}));
    if(gi===1)form.append(btn('Copy customer address','small',()=>{['name','address','postcode','phone'].forEach(k=>inputs['job_'+k].value=inputs[k].value);}));
    const g=el('div',{class:'fields'});
    list.forEach(([k,label,type])=>{const i=type==='area'?el('textarea',{rows:3,name:k}):el('input',{type:type||'text',name:k,autocomplete:'off'});i.value=(c&&c[k])||'';inputs[k]=i;if(/postcode/.test(k))i.onblur=()=>i.value=fmtPostcode(i.value);const f=labelled(label,i);if(type==='area'||k==='name')f.classList.add('full');g.append(f);});
    form.append(g);
  });
  const done=id=>{editing=null;go(id?'customers/'+id:'customers');};
  form.append(el('div',{class:'bar end'},btn('Cancel','',()=>done(c&&c.id)),el('button',{type:'submit',class:'btn primary',text:'Save customer'})));
  form.onsubmit=async e=>{
    e.preventDefault();const v={};CUST_FIELDS.forEach(k=>v[k]=(inputs[k].value||'').trim());
    if(!v.name){inputs.name.classList.add('err');inputs.name.focus();toast('Please enter the customer name',true);return;}
    if(v.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)){inputs.email.classList.add('err');inputs.email.focus();toast('That email address does not look right',true);return;}
    v.postcode=fmtPostcode(v.postcode);v.job_postcode=fmtPostcode(v.job_postcode);
    if(!c&&customers.some(x=>x.name.toLowerCase()===v.name.toLowerCase())&&!await confirmX('A customer called "'+v.name+'" already exists. Add another one anyway?','Add anyway'))return;
    const rec=c?{...c,...v}:{...v,active:1,date_added:today()};
    const id=await put('customers',rec);await loadAll();toast(c?'Customer saved':'Customer added');done(id);
  };
  return form;
}

/* ---------- CERTIFICATES ---------- */
let certQ='',certFilter='all';
function renderCertificates(root){
  const list=el('div');
  root.append(header('Certificates',certs.length+' saved',searchBox('Search customer, form or number',certQ,v=>{certQ=v;draw();}),btn('New certificate','primary',()=>newCertificate(),'plus')));
  const draw=()=>{
    const t=certQ.trim().toLowerCase();
    const rows=certs.filter(c=>(certFilter==='all'||(certFilter==='draft'?!isIssued(c):certFilter==='completed'?c.status==='completed':c.status==='void'||c.status==='amended'))&&(!t||[c.customer_name,c.form_name,certLabel(c),c.amends,c.job_ref,c.scheme_ref].join(' ').toLowerCase().includes(t)));
    list.textContent='';
    list.append(card(null,el('div',{class:'cardhead'},el('h2',{text:'All certificates'}),chipsRow([['all','All'],['draft','Drafts'],['completed','Completed'],['closed','Void / amended']],certFilter,k=>{certFilter=k;draw();})),
      table('certs',[
        {h:'Cert. no.',v:c=>c.cert_no||'',c:c=>el('b',{text:certLabel(c)}),cls:'nw'},{h:'Customer',v:c=>c.customer_name||'',c:c=>c.customer_name||'(no customer)'},
        {h:'Form',v:c=>c.form_name||'',c:c=>c.form_name||''},{h:'Date',v:c=>c.date||'',c:c=>certDate(c),cls:'nw'},
        {h:'Next due',v:c=>c.next_due||'9999',c:c=>fmtD(c.next_due)||'—',cls:'nw'},{h:'Status',v:c=>c.status||'',c:c=>el('span',{class:'badge '+statusCls(c),text:statusText(c)}),cls:'nw'},
        {h:'',cls:'act',c:c=>el('span',{class:'bar tight'},btn('Renew','small',()=>renewCert(c),'renew'),btn('PDF','small',()=>viewPdf(c),'file'),isIssued(c)?null:btn('','small icon',async()=>{if(await deleteCert(c))render();},'trash'))}
      ],rows,{sort:3,dir:-1,open:c=>go('cert/'+c.id),empty:certs.length?'No matches':'No certificates yet'})));
    list.querySelectorAll('.btn.icon').forEach(b=>b.setAttribute('aria-label','Delete draft'));
  };
  draw();root.append(list);
}

/* ---------- BLANK FORMS ---------- */
/* favourite blank forms: a choice about this screen, so it is kept beside the app, not in the records */
const formKey=f=>f.file||'added:'+f.name;
function favForms(){try{const x=JSON.parse(ls.get('fav')||'[]');return Array.isArray(x)?x:[];}catch(e){return[];}}
let formsView=null; /* null: open on favourites if there are any */
function renderForms(root){
  root.append(header('Blank forms','Your logo and company name are printed on every filled form.',
    btn('Add a PDF form','',async()=>{const fs=await pickFile('application/pdf',true);for(const f of fs)await put('forms',{name:f.name.replace(/\.pdf$/i,'').replace(/[-_]/g,' '),file:'',bytes:new Uint8Array(await f.arrayBuffer()),added:today()});if(fs.length){formsView='all';await loadAll();render();toast(fs.length+' form(s) added');}},'plus'),
    btn('Restore the built-in forms','',async()=>{const n=await seedForms();render();toast(n?n+' form(s) restored':'All built-in forms are already here');})));
  const holder=el('div',{class:'stack'});root.append(holder);
  getMeta().then(meta=>{
    const draw=focusKey=>{
      const favs=favForms(),isFav=f=>favs.includes(formKey(f));
      const count=forms.filter(isFav).length;
      if(!formsView)formsView=count?'fav':'all';
      const favOnly=formsView==='fav';
      const rows=favOnly?forms.filter(isFav):forms;
      const show=v=>{formsView=v;draw();const on=holder.querySelector('.chip.on');if(on)on.focus();};
      const star=f=>{
        const on=isFav(f),b=el('button',{type:'button',class:'fav'+(on?' on':''),'data-fav':formKey(f),'aria-pressed':on,'aria-label':'Favourite: '+f.name,
          title:on?'Remove from favourites':'Add to favourites'},icon('star',16),el('span',{text:on?'Favourite':'Add'}));
        b.onclick=()=>{
          const at=rows.indexOf(f);
          ls.set('fav',JSON.stringify(on?favs.filter(k=>k!==formKey(f)):[...favs,formKey(f)]));
          if(on&&favOnly){toast('"'+f.name+'" hidden. It is still under All forms.');const next=holder.querySelectorAll('[data-fav]')[at+1]||holder.querySelectorAll('[data-fav]')[at-1];draw(next&&next.dataset.fav);}
          else draw(formKey(f));
        };
        return b;
      };
      holder.textContent='';
      holder.append(el('div',{class:'bar favbar'},
        chipsRow([['all','All forms ('+forms.length+')'],['fav','Favourites only ('+count+')']],favOnly?'fav':'all',show),
        el('span',{class:'muted',text:favOnly?'Other forms are hidden, not deleted. Choose All forms to see them.':'Click the star beside the forms you use. This page and New certificate will then show just those.'})));
      holder.append(card(null,table('forms',[
        {h:'Favourite',v:f=>isFav(f)?0:1,c:star,cls:'nw'},
        {h:'Form',v:f=>f.name,c:f=>el('b',{text:f.name})},{h:'Size',v:f=>f.bytes.length,c:f=>fmtSize(f.bytes.length),cls:'nw'},
        {h:'',cls:'act',c:f=>el('span',{class:'bar tight'},
          meta[f.file]?btn('For a customer','small',()=>newCertificate({form:f.file}),'users'):null,
          meta[f.file]?btn('New customer','small',()=>newCertificate({form:f.file,newCust:true}),'plus'):null,
          btn('Print blank','small',async()=>{let b=f.bytes;try{b=await stampPdf(b,company);}catch(e){}showPdf(await shadeBlank(b,f.file),f.name);},'print'),
          f.file?null:btn('Remove','small danger',async()=>{if(await confirmX('Remove "'+f.name+'" from your forms?','Remove',true)){await del('forms',f.id);await loadAll();render();}}))}
      ],rows,{sort:1,empty:favOnly?'No favourites yet. Choose All forms and click a star.':'No forms stored'})));
      if(focusKey){const x=[...holder.querySelectorAll('[data-fav]')].find(e=>e.dataset.fav===focusKey);if(x)x.focus();}
    };
    draw();
  });
}
/* ---------- COMPANY & ENGINEER ---------- */
const UF=[['full_name','Engineer name *'],['job_title','Job title'],['gas_safe_id_card_no','Gas Safe ID card no.'],['id_card_expiry','ID card expiry','date'],['phone','Phone','tel'],['email','Email','email'],['address','Address','area'],['postcode','Postcode'],['qualifications','Qualifications / ACS','area']];
const COF=[['company_name','Company name'],['address','Address','area'],['postcode','Postcode'],['phone','Phone','tel'],['email','Email','email'],['website','Website'],['gas_safe_reg_no','Gas Safe reg no.'],['scheme_reg_no','Competent person scheme no.']];
let userId;
function fieldSet(spec,values,inputs){
  const g=el('div',{class:'fields two'});
  spec.forEach(([k,label,type])=>{const i=type==='area'?el('textarea',{rows:3,name:k}):el('input',{type:type||'text',name:k,autocomplete:'off'});i.value=(values&&values[k])||'';inputs[k]=i;if(k==='postcode')i.onblur=()=>i.value=fmtPostcode(i.value);g.append(labelled(label,i));});
  return g;
}
function numbersCard(){
  const pre=el('input',{type:'text',value:company.cert_prefix||'',maxlength:'16',autocomplete:'off',autocapitalize:'characters',placeholder:'e.g. ACME',id:'cert_prefix'});
  const letter=el('select',{'aria-label':'Letter for this device'});'PLWMDRST'.split('').forEach(x=>letter.append(el('option',{value:x,text:x})));letter.value=settings.letter;
  const nextEl=el('b'),show=()=>nextEl.textContent=nextCertNo(pre.value);
  pre.oninput=show;letter.onchange=async()=>{settings.letter=letter.value;await saveSettings();show();};
  show();
  return card('Certificate numbers',el('div',{class:'pad'},
    el('div',{class:'fields two'},labelled('Your prefix (letters and numbers)',pre),labelled('Letter for this device',letter)),
    el('p',{},'Next number: ',nextEl),
    el('p',{class:'muted',text:'A number is given and locked when you press Mark completed. The letter stops two devices giving out the same number. Signing in to sync gives each device its own letter; without sync, choose a different letter on each device.'}),
    el('div',{class:'bar end'},btn('Save prefix','primary',async()=>{const v=cleanPrefix(pre.value);if(!v)return toast('Type a prefix using letters or numbers',true);if(await claimPrefix(v)){toast('Prefix saved: '+v);render();}}))));
}
/* A prefix belongs to one business: the online service reserves it. That needs a signal once; after that
   completing certificates works with no signal. */
const prefixStamp=p=>p+':'+(ls.get('email')||'');
async function claimPrefix(v){
  try{await api('/prefix',{prefix:v});}
  catch(e){toast(e.offline?'No signal. Reserving a new prefix needs a signal, just this once.':e.status===404?'The online service has not been updated yet. Try again later.':e.message,true);return false;}
  await put('company',{...company,cert_prefix:v,cert_prefix_ok:prefixStamp(v),id:1});await loadAll();return true;
}
/* asked the first time a certificate needs a number */
async function needPrefix(){
  const have=cleanPrefix(company.cert_prefix);
  if(have&&company.cert_prefix_ok===prefixStamp(have))return true;
  if(have&&navigator.onLine&&await claimPrefix(have))return true;
  return !!await ask('Choose your certificate prefix',(sh,pick)=>{
    const i=el('input',{type:'text',value:have,maxlength:'16',autocomplete:'off',autocapitalize:'characters',placeholder:'e.g. ACME'}),next=el('b'),show=()=>next.textContent=nextCertNo(i.value,live&&live.cert.form_file);
    i.oninput=show;show();
    const ok=btn('Use this prefix','primary',async()=>{const v=cleanPrefix(i.value);if(!v){toast('Type a prefix using letters or numbers',true);i.focus();return;}ok.disabled=true;if(await claimPrefix(v))pick(v);else ok.disabled=false;});
    i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok.click();}};
    sh.append(el('p',{text:'This goes at the front of every certificate number. No other business can use the same one. Reserving it needs a signal, just once.'}),labelled('Your prefix',i),el('p',{},'This certificate will be ',next),
      el('div',{class:'bar end'},btn('Cancel','',()=>pick('')),ok));
    i.focus();
  });
}
function renderCompany(root){
  root.append(header('Company & engineer','These fill in automatically on every new certificate.'));
  const ci={};let logo=company.logo&&company.logo.length?company.logo:null,mime=company.logo_mime||'',url=null;
  const prev=el('div',{class:'logoprev'});
  const showLogo=()=>{prev.textContent='';if(url)URL.revokeObjectURL(url);url=null;if(logo){url=URL.createObjectURL(new Blob([logo],{type:mime}));prev.append(el('img',{src:url,alt:'Company logo'}));}else prev.append(el('span',{class:'muted',text:'No logo yet'}));};
  showLogo();
  const coForm=el('form',{class:'card pad'},el('h2',{text:'Company'}),fieldSet(COF,company,ci),el('h3',{text:'Logo (printed at the top right of every form)'}),prev,
    el('div',{class:'bar'},btn('Choose logo picture','',async()=>{const[f]=await pickFile('image/png,image/jpeg');if(!f)return;const u=new Uint8Array(await f.arrayBuffer());const png=u[0]===0x89&&u[1]===0x50,jpg=u[0]===0xFF&&u[1]===0xD8;
      if(!png&&!jpg)return toast('Please choose a PNG or JPG picture',true);if(u.length>12*1024*1024)return toast('That picture is over 12 MB. Please use a smaller one.',true);
      try{({logo,mime}=await shrinkLogo(u,png?'image/png':'image/jpeg'));}catch(e){console.warn('logo',e);return toast('That picture could not be read',true);}
      showLogo();toast('Logo added - click Save company to keep it');}),btn('Remove logo','danger',()=>{logo=null;mime='';showLogo();})),
    el('div',{class:'bar end'},el('button',{type:'submit',class:'btn primary',text:'Save company'})));
  coForm.onsubmit=async e=>{e.preventDefault();const v={};COF.forEach(([k])=>v[k]=ci[k].value.trim());v.postcode=fmtPostcode(v.postcode);
    await put('company',{...company,...v,id:1,logo,logo_mime:mime,show_logo:1,show_name:1});await loadAll();toast('Company saved');render();};
  if(userId===undefined||(userId!==null&&!users.some(u=>u.id===userId)))userId=users.length?users[0].id:null;
  const user=users.find(u=>u.id===userId),ui={};
  const sel=el('select',{'aria-label':'Engineer'});users.forEach(u=>sel.append(el('option',{value:u.id,text:u.full_name+(u.is_default?' (default)':'')})));sel.append(el('option',{value:'',text:'+ New engineer'}));sel.value=userId==null?'':String(userId);sel.onchange=()=>{userId=sel.value?+sel.value:null;render();};
  const def=el('input',{type:'checkbox'});def.checked=!!(user&&user.is_default)||!users.length;
  const uForm=el('form',{class:'card pad'},el('h2',{text:'Engineer'}),sel,fieldSet(UF,user,ui),el('label',{class:'chk'},def,'Use this engineer by default on forms'),
    el('div',{class:'bar end'},user?btn('Delete','danger',async()=>{if(!await confirmX('Delete '+user.full_name+'?','Delete',true))return;await del('users',user.id);await loadAll();userId=undefined;render();},'trash'):null,el('button',{type:'submit',class:'btn primary',text:'Save engineer'})));
  uForm.onsubmit=async e=>{e.preventDefault();const v={};UF.forEach(([k])=>v[k]=ui[k].value.trim());
    if(!v.full_name){ui.full_name.classList.add('err');return toast("Please enter the engineer's name",true);}
    v.postcode=fmtPostcode(v.postcode);const d=def.checked?1:0;
    if(d)for(const u of users)if(u.is_default&&u.id!==userId){u.is_default=0;await put('users',u);}
    userId=await put('users',{...(user||{}),...v,is_default:d,active:1});await loadAll();
    if(!users.some(u=>u.is_default)){const u=users.find(x=>x.id===userId);u.is_default=1;await put('users',u);await loadAll();}
    toast('Engineer saved');render();};
  root.append(el('div',{class:'split even'},coForm,uForm),numbersCard());
}


/* ---------- BACKUP TO YOUR CLOUD (via a folder you choose) ---------- */
const CLOUD_STEPS={
  'OneDrive':[
    'Open File Explorer (Windows) or Finder (Mac) and look for the OneDrive folder. On Windows it is in the left-hand list.',
    'Inside OneDrive, make a new folder called GazSafe (right-click, New, Folder).',
    'Come back here, press "Choose folder" and pick that GazSafe folder inside OneDrive.',
    'Check it is copying: the small cloud icon next to the folder shows green ticks when it is safely online.'],
  'Google Drive':[
    'Install "Google Drive for desktop" from Google if you have not (it makes a Google Drive folder on this computer).',
    'Open the Google Drive folder and make a new folder called GazSafe inside "My Drive".',
    'Come back here, press "Choose folder" and pick that GazSafe folder.',
    'Check it is copying: the Google Drive icon near the clock shows "Up to date" when everything is online.'],
  'Dropbox':[
    'Install the Dropbox app if you have not (it makes a Dropbox folder on this computer).',
    'Inside Dropbox, make a new folder called GazSafe.',
    'Come back here, press "Choose folder" and pick that GazSafe folder.',
    'Check it is copying: a green tick shows on the folder when it is saved online.'],
  'iCloud Drive':[
    'On a Mac, open Finder and click iCloud Drive in the left-hand list. On Windows, install "iCloud for Windows" and tick iCloud Drive.',
    'Inside iCloud Drive, make a new folder called GazSafe.',
    'Come back here, press "Choose folder" and pick that GazSafe folder.',
    'Check it is copying: no little cloud-with-arrow icon beside the folder means it has finished uploading.']
};
function cloudHelp(){
  sheet('Back up to the cloud',(sh,close)=>{
    let mode=ls.get('cloudHelpMode')||'quick';
    const body=el('div',{class:'stack'});
    const draw=()=>{
      body.replaceChildren();
      body.append(el('div',{class:'bar'},
        btn('Quick',mode==='quick'?'primary':'',()=>{mode='quick';ls.set('cloudHelpMode',mode);draw();}),
        btn('Step by step',mode==='guided'?'primary':'',()=>{mode='guided';ls.set('cloudHelpMode',mode);draw();})));
      if(!folder.canUse){
        body.append(el('p',{text:'This browser cannot save into a folder by itself. Use "Share backup", then pick Save to Files, Google Drive or OneDrive from the menu that opens. Do this every week or so.'}),
          btn('Share backup','primary',shareBackup));
        return;
      }
      if(mode==='quick'){
        body.append(el('p',{text:'Pick a folder that lives inside OneDrive, Google Drive, Dropbox or iCloud Drive. GazSafe saves your backup there and your cloud app copies it online by itself.'}),
          el('p',{class:'muted',text:'Nothing is sent by GazSafe. The copy goes to your own cloud account.'}),
          btn(folder.dir?'Change folder':'Choose folder','primary',()=>{close();chooseFolder();},'folder'));
      }else{
        body.append(el('p',{text:'Which cloud do you use?'}));
        const steps=el('div',{class:'stack'});
        const bar=el('div',{class:'bar'});
        Object.keys(CLOUD_STEPS).forEach(name=>bar.append(btn(name,'',()=>{
          steps.replaceChildren(el('h4',{text:name}),el('ol',{},...CLOUD_STEPS[name].map(t=>el('li',{text:t}))),
            btn(folder.dir?'Change folder':'Choose folder','primary',()=>{close();chooseFolder();},'folder'),
            el('p',{class:'muted',text:'To get your records back on a new computer: install the same cloud app, wait for the GazSafe folder to appear, then in GazSafe choose that folder. The latest backup is found and offered automatically.'}));
        })));
        body.append(bar,steps,el('p',{class:'muted',text:'Not sure? Choose OneDrive on Windows, iCloud Drive on a Mac, or any you already use. If you use none, "Quick" still works with any folder; keep a copy on a USB stick too.'}));
      }
    };
    draw();sh.append(body);
  });
}
async function shareBackup(){
  try{
    await saveCertNow();
    const file=new File([JSON.stringify(backupData(await currentData(true)))],backupName(),{type:'application/json'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'GazSafe backup'});markBackup();toast('Backup shared');}
    else{await makeBackupDownload();toast('Backup downloaded. Open your Downloads and save it to your cloud.');}
  }catch(e){if(e.name!=='AbortError')toast('Could not share: '+e.message,true);}
  render();
}

/* ---------- IMPORT & BACKUP ---------- */
async function renderData(root){
  root.append(header('Import & backup',signedIn()?'Your records are on this device and synced to your account. Keep backups too.':'Your records are kept on this device. Keep backups.'));
  const imp=card('Import customers',el('div',{class:'pad'},el('p',{text:'EasyInvoice backup, CSV spreadsheet, vCard (.vcf) or CUSTOMERS.db. You see a preview first. Customers already here (same name and postcode) are skipped.'}),
    el('p',{class:'muted',text:'You can also drag a file onto this window.'}),
    el('div',{class:'bar'},btn('Choose a file to import','primary',()=>importFlow(),'imp'),btn('Export customers as CSV','',()=>{
      const cols=['id',...CUST_FIELDS,'active','date_added'];const safe=v=>/^[=+\-@\t\r]/.test(String(v||''))?"'"+v:v;
      download(new Blob(['﻿'+cols.join(',')+'\r\n'+customers.map(r=>cols.map(c=>csvEsc(safe(r[c]))).join(',')).join('\r\n')],{type:'text/csv'}),'CUSTOMERS.csv');}))));
  const last=ls.get('lastBackup');
  const bak=card('Backup and restore',el('div',{class:'pad'},el('p',{text:'A backup file holds your customers, certificates, engineer and company details.'}),
    el('p',{class:'muted',text:'Restoring with "Add" skips anything already here, so it does not copy across edits to existing records. "Replace everything" makes this computer an exact copy of the file.'}),
    el('div',{class:'kv',text:'Last backup: '+(last?new Date(last).toLocaleString('en-GB'):'never')}),
    el('div',{class:'bar'},btn('Download a backup file','primary',async()=>{await makeBackupDownload();render();}),btn('Restore from a backup file','',()=>importFlow()))));
  const fold=card('Your folder',el('div',{class:'pad'},
    el('div',{class:'kv'},icon('folder'),' ',folder.dir?folder.dir.name+(folder.ok?'':' (paused)'):folder.canUse?'No folder chosen':'This browser saves to your Downloads folder (Chrome can use your own folder)'),
    el('p',{class:'muted',text:'PDFs go in Certificates, one subfolder per customer. Backups go in Backups (one a day, the last 30 kept). Note: if you pick a OneDrive or iCloud folder, Windows or macOS will copy it online.'}),
    el('div',{class:'bar'},folder.canUse?btn(folder.dir?'Change folder':'Choose folder','primary',chooseFolder,'folder'):null,folder.dir&&!folder.ok?btn('Allow saving','',reconnectFolder):null,btn('Back up to the cloud','',cloudHelp))));
  let persisted='unknown';try{persisted=(await navigator.storage.persisted())?'protected':'not protected - keep backups';}catch(e){}
  const info=card('This computer',el('div',{class:'pad'},
    el('div',{class:'kv',text:customers.length+' customers · '+users.length+' engineer(s) · '+forms.length+' forms · '+certs.length+' certificates'}),
    el('div',{class:'kv',text:'Browser storage: '+persisted}),el('div',{class:'kv',text:'Version '+APP_VERSION+' ('+APP_BUILT+')'}),
    el('div',{class:'bar'},btn('Check for app update','',checkUpdate),btn('Delete ALL data on this computer','danger',async()=>{
      if(!await confirmX('Delete every customer, certificate, engineer, company detail and form from this browser?'+(signedIn()?' This device is signed out of sync first. Your online copy and other devices are not touched.':''),'Delete all',true))return;
      if(!await confirmX('Really delete everything? Make sure you have a backup.','Yes, delete',true))return;
      clearTimeout(dataT);await syncForget(true);for(const s of['customers','users','company','forms','certs'])await clearStore(s);await loadAll();await seedForms();ls.del('welcomed');ls.del('fav');ls.del('formView');ls.del('remindDays');ls.del('notified');toast('Everything deleted');go('dashboard');}))));
  if(route().page!=='data')return;
  root.append(el('div',{class:'split even'},el('div',{class:'stack'},imp,bak),el('div',{class:'stack'},fold,info)));
}

/* ---------- HELP ---------- */
function renderHelp(root){
  const pad=(...k)=>el('div',{class:'pad'},...k);
  const p=t=>el('p',{text:t}),steps=(...t)=>el('ol',{class:'steps'},...t.map(x=>el('li',{text:x}))),list=(...t)=>el('ul',{class:'steps'},...t.map(x=>el('li',{text:x})));
  root.append(header('Help','How to get the best from GazSafe PC'));
  const browser=card('On a computer',pad(
    p('Use Safari or Google Chrome on a Mac. Use Chrome or Microsoft Edge on a Windows PC.'),
    list('Safari on a Mac: File menu, then Add to Dock (needs macOS Sonoma 14 or newer).',
      'Chrome: the three dots, then Cast, save and share, then Install page as app.'),
    p('Chrome and Edge can save your PDFs and backups straight into a folder you choose. Safari saves them to your Downloads folder.'),
    el('p',{class:'kv'},el('b',{text:folder.canUse?'This browser can use your own folder.':'This browser saves to your Downloads folder.'})),
    p('Always open GazSafe from the same icon. Your records are kept there. Do not use a private or incognito window.')));
  const phone=card('On a phone',pad(list(
    'iPhone, Safari: tap Share (you may need the ... button first), then Add to Home Screen.',
    'iPhone, Chrome: tap Share in the address bar, then Add to Home Screen.',
    'On an iPhone, or Safari on a Mac, the new icon starts empty. Open it and choose "I already have an account".',
    'The Dashboard has a switch for Mobile version or Desktop version.',
    'In a certificate, the form preview stays at the top and follows the box you are in. Hide takes it away.',
    'View PDF, Print and Save PDF open a screen with Share, save or print.')));
  const why=card('Why install it, not just bookmark it?',pad(whyList(),whyNote(),isInstalled()?el('p',{class:'kv'},el('b',{text:'You are using the installed app.'})):el('div',{class:'bar'},btn('How to install on this device','primary',installSheet))));
  const start=card('Getting started',pad(steps(
    'Company & engineer: add your details and logo. They are filled in on every form.',
    'Import & backup: bring in customers from a GazSafe backup, EasyInvoice, a spreadsheet (CSV) or a vCard. You see the list first: tick the customers you want, or use Select all or Select none.',
    'Import & backup, Choose folder: make a new folder, such as GazSafe inside Documents, pick it, and allow the browser to save changes.',
    'New certificate: pick a form and a customer, fill it in, then Save PDF or Print.',
    'Signatures: on a touch screen, tap Sign on screen and sign with a finger or pen. Or type a name instead.',
    'Blank forms: star the forms you use. New certificate and Blank forms then show just those, with a button to show all.')));
  const remindHelp=card('Reminders',pad(list(
    'Reminders lists everyone who is due soon or overdue, 12 months from the last issue date.',
    'For work done before you used this app, add the Last issue date on the customer.',
    'Email customer opens a ready-written email with a copy to you. Check it, then press Send.',
    'Turn on pop-up notices to be told once a day when you open the app.')));
  const folderHelp=card('Your folder and backups',pad(list(
    'PDFs are saved in Certificates, with one subfolder for each customer.',
    'Backups are saved in Backups. Copy one to a memory stick now and then.',
    'If saving is paused after reopening the browser, click Allow saving.',
    'Clearing "site data" in the browser removes your records. Keep a backup.')));
  const keys=card('Keyboard shortcuts',pad(p(IS_MAC?'⌘ is the Command key, next to the space bar.':'On a Mac, use Command instead of Ctrl.'),list(
    'N: new certificate','/ : jump to the search box','Tab: next box. Enter: down','Y, N, P, F or A: pick Yes, No, Pass, Fail or N/A in a button row',
    MOD+' + Enter: next section',MOD+' + S: save the PDF',MOD+' + P: print')));
  const numberHelp=card('Certificate numbers',pad(list(
    'Set your prefix under Company & engineer. It is yours alone, and reserving it needs a signal once.',
    'A number looks like ACME-CP12-26-P-0001: your prefix, the form, the year, this device\u2019s letter and a count that never restarts.',
    'A new certificate is a DRAFT and prints stamped DRAFT - NOT A CERTIFICATE. The number is given when you press Mark completed.',
    'A completed certificate is locked. To correct it press Amend: you get a new certificate, with a new number, that says which one it replaces. To cancel it press Void.',
    'Automatic numbers are never used twice. A completed certificate cannot be deleted.',
    'Press Mark completed before you print or send the customer their copy.',
    'Job and scheme references can be added at any time. They are not printed.',
    ...(OWN_NUMBER?['Beta only: Own number lets the engineer type a number on a draft. It is not advised, and it is the engineer\u2019s responsibility.']:[]))));
  const whatHelp=card('What this app is',pad(el('p',{text:RECORD_ONLY})));
  const syncHelp=card('Sync between devices',pad(list(
    'Changes sync by themselves when there is a signal. With no signal, carry on: they sync later.',
    'Leave the app open for a few seconds after finishing, so it can send your work.',
    'If two devices change the same box, one certificate is kept and the other is saved as a "(copy)".',
    'A deletion is copied to your other devices too.',
    'Something wrong? Sync & beta, Report a problem.')));
  const trouble=card('If something is not right',pad(list(
    'Old version showing: close the tab, open it again, then reload once or twice.',
    'No Choose folder button: Safari cannot save into a folder. Use Chrome if you want that.',
    'Works offline: open it once with the internet on first.',
    'Check for a new version under Import & backup, Check for app update.')),
    pad(el('p',{class:'muted',text:'Version '+APP_VERSION+' ('+APP_BUILT+')'})));
  root.append(el('div',{class:'split even'},el('div',{class:'stack'},whatHelp,numberHelp,why,phone,syncHelp,browser,start,remindHelp),el('div',{class:'stack'},folderHelp,keys,trouble)));
}

/* ---------- start up, updates, offline ---------- */
let updateReady=false;
async function checkUpdate(){
  try{const r=await navigator.serviceWorker.getRegistration();if(!r)return toast('Offline support is not active here',true);await r.update();toast(r.installing||r.waiting?'Downloading the new version...':'You have the latest version');}
  catch(e){toast('Could not check - are you online?',true);}
}
/* if the offline copy has been cleared, put it back */
async function offlineSelfRepair(){
  try{if(!self.caches||!navigator.onLine)return;
    const list=await(await fetch('files.json',{cache:'no-store'})).json();const c=await caches.open('gazsafe-pc-'+APP_VERSION);
    const have=new Set((await c.keys()).map(r=>r.url));
    const missing=list.filter(f=>!have.has(new URL(f,location.href).href));
    if(missing.length)await c.addAll(missing);
  }catch(e){console.warn('offline copy',e);}
}
async function boot(){
  try{await loadAll();await loadSettings();}catch(e){document.body.textContent='This browser cannot store data (are you in a private window?): '+e.message;return;}
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist();}catch(e){}
  await initFolder();
  try{await seedForms();}catch(e){console.warn('forms',e);}
  /* a large logo saved by an earlier version is shrunk once, so it can sync */
  try{if(company.logo&&company.logo.length>900*1024){const x=await shrinkLogo(company.logo,company.logo_mime||'image/png');await put('company',{...company,logo:x.logo,logo_mime:x.mime});await loadAll();}}catch(e){console.warn('logo',e);}
  window.addEventListener('hashchange',()=>{if(route().page!=='customers')editing=null;document.querySelectorAll('.overlay').forEach(o=>o.remove());render();window.scrollTo(0,0);});
  const start=()=>{initSync();flushLog();};
  await render();
  if(ls.get('terms')===TERMS)start();else showGate(start);
  notifyDue();
  if('serviceWorker' in navigator){
    const had=!!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had){updateReady=true;banner();}});
    navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(offlineSelfRepair).catch(e=>console.warn('offline',e));
  }
  window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
  window.addEventListener('drop',async e=>{const f=e.dataTransfer.files[0];if(!f)return;e.preventDefault();if(document.querySelector('.gate')||locked())return;if(await confirmX('Import "'+f.name+'"? You will see a preview first.','Continue'))importFlow(f);});
  document.addEventListener('keydown',e=>{
    const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(live)savePdf(live.cert);}
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'&&live){e.preventDefault();viewPdf(live.cert,true);}
    else if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&live){e.preventDefault();nextSection();}
    else if(!typing&&!locked()&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('.overlay,.gate')){
      if(e.key==='/'){const s=$('[data-search]');if(s){e.preventDefault();s.focus();}}
      else if(e.key.toLowerCase()==='n'&&!live&&!e.target.closest('[data-group]')){e.preventDefault();newCertificate();}
    }
  });
}
window.addEventListener('DOMContentLoaded',boot);

function comingSoon(t){const b=btn(t,'',()=>{},'file');b.disabled=true;b.setAttribute('aria-disabled','true');return b;}
