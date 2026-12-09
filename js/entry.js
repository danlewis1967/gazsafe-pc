"use strict";
/* The certificate screen: quick entry with a live preview, or typing straight onto the page ("form view"). */
const LOCS=['Kitchen','Lounge','Bathroom','Utility','Bedroom','Hall','Loft','Garage'];
const TYPES=['Boiler','Cooker','Hob','Gas fire','Water heater','Dryer'];
const FLUES=[['OF','OF'],['RS','RS'],['FL','FL']];
const YN=['Yes','No'],YNA=['Yes','No','N/A'],PF=['Pass','Fail','N/A'];
const CHECKS=[['chk.ecv','Emergency control accessible'],['chk.tight','Tightness test satisfactory'],['chk.pipe','Visible pipework satisfactory'],['chk.bond','Protective bonding in place'],['chk.co_fitted','CO alarm fitted'],['chk.co_ok','CO alarm tested and working']];
const pairs=a=>a.map(o=>Array.isArray(o)?o:[o,o]);
let view=null; /* {els: name -> [updaters]} for the open certificate */

/* ---------- values ---------- */
const isNumberBox=n=>!!n&&numberBoxes(live.meta).includes(n);
function setVal(name,v){
  if(isNumberBox(name)||isIssued(live.cert))return;
  const cert=live.cert;
  if(v===''||v==null||v===false)delete cert.vals[name];else cert.vals[name]=v;
  (view.els.get(name)||[]).forEach(fn=>fn());
  touch();
  warnLater(name);
}
const watch=(name,fn)=>{(view.els.get(name)||view.els.set(name,[]).get(name)).push(fn);};
const val=n=>live.cert.vals[n]||'';
const getLines=names=>names.map(val).filter(Boolean).join('\n');
function setLines(names,text){let a=text.split('\n').map(x=>x.trim()).filter(Boolean);if(a.length>names.length){const tail=a.splice(names.length-1).join(', ');a.push(tail);}names.forEach((n,i)=>setVal(n,a[i]||''));}
function allNames(items,out){(items||[]).forEach(it=>{if(it.n)out.push(it.n);if(it.names)out.push(...it.names);if(it.opts&&it.k==='choice')it.opts.forEach(o=>out.push(o.n));});return out;}
const rowHas=row=>allNames(row.items,[]).some(n=>live.cert.vals[n]);

/* ---------- what goes on the screen for each form ---------- */
/* text boxes whose question has a short standard answer get quick-pick buttons */
function quickFor(label){
  const l=(label||'').toLowerCase();
  if(/flue type/.test(l))return FLUES;
  if(/^id \/ ar$/.test(l))return pairs(['ID','AR']);
  if(/ratio|ppm|co2|o2 |pressure|rate|input|volume|temp|mbar|\(kw|\(%\)|serial|make|model|^type|appliance type|location|year|ref|date|time|name|^defect|action|remedial|expiry|efficiency|clearance|notes|comments|description|period|duration|medium|gauge/.test(l))return null;
  if(/^(safety device|ventilation|visual condition|flue performance)|tightness (test )?(ok|satisfactory)|emission|flue flow test|integrity|flue \/ vent|flue and vent/.test(l))return pairs(PF);
  if(/\bok\b|fitted|serviced|inspected|\bsafe\b|landlord|issued|correct|checked|accessible|working|acceptable|available|recommended|carried out|up to date|in date|explained|conforms|operating|satisfactory|evidence|\?$/.test(l))return pairs(YNA);
  return null;
}
const upgrade=it=>{if(it.k!=='text'||it.ml)return it;const o=quickFor(it.label);return o?{k:'pick',n:it.n,label:it.label,opts:o}:{...it,list:/^location/i.test(it.label)?'dl_loc':/(appliance )?type$/i.test(it.label)&&!/flue|property|premises|meter|gas|gauge/i.test(it.label)?'dl_type':/^make/i.test(it.label)?'dl_make':null};};
function cp12Rows(){
  return[1,2,3,4,5,6].map(i=>{const P='a'+i+'.',t=(label,k,x)=>({k:'text',n:P+k,label,...x}),p=(label,k,o)=>({k:'pick',n:P+k,label,opts:pairs(o)});
    const trio=(label,a,b,c)=>({k:'trio',label,names:[P+a,P+b,P+c],sub:['Ratio','CO ppm','CO2 %']});
    return{title:'Appliance '+i,items:[t('Location','location',{list:'dl_loc'}),t('Type','type',{list:'dl_type'}),t('Make','make',{list:'dl_make'}),t('Model','model'),
      p('Flue type','flue_type',['OF','RS','FL']),p("Landlord's appliance",'owned',YN),p('Inspected','inspected',YN),
      t('Operating pressure (mbar)','pressure'),t('Heat input (kW/h)','input'),
      trio('High: ratio / CO ppm / CO2 %','hi_ratio','hi_co','hi_co2'),trio('Low: ratio / CO ppm / CO2 %','lo_ratio','lo_co','lo_co2'),
      p('Safety devices','devices',PF),p('Ventilation','vent',PF),p('Flue and termination','flue_visual',PF),p('Flue performance','flue_test',PF),
      p('Serviced','serviced',YN),p('Safe to use','safe',YN),p('Warning notice issued','notice',YN),t('Defects identified','defects',{ml:1,none:1}),t('Remedial action taken','remedial',{ml:1})]};});
}
function sections(cert,meta){
  const A=meta.auto,out=[{title:'Customer and job address',people:true,extra:(meta.guide&&meta.guide.people_extra)||[]}];
  if(meta.guide){
    meta.guide.steps.forEach(s=>out.push(s.kind==='table'?{title:s.title,noun:s.noun||'Item',table:s.rows.map(r=>({title:r.title,items:r.items.map(upgrade)}))}:{title:s.title,items:s.items}));
  }else{
    out.push({title:'Appliances',noun:'Appliance',table:cp12Rows()});
    out.push({title:'Safety checks',items:[...CHECKS.map(([n,label])=>({k:'check',n,label})),{k:'pick',n:'chk.standard',label:'Tightness test standard used',opts:pairs(['IGEM/UP/1B Ed 4','IGEM/UP/1A Ed 2','IGEM/UP/1 Ed 2'])}],tickAll:1});
    out.push({title:'Comments',items:[{k:'text',n:'notes',label:'Comments',ml:1}]});
  }
  const page=n=>meta.pages.length>1?' (page '+((meta.fields.find(f=>f.n===n)||{p:0}).p+1)+')':'';
  const eng=users.find(u=>u.id===cert.engineer_id),fin=[],named=new Set();
  const add=it=>{if(it.n){if(named.has(it.n))return;named.add(it.n);}fin.push(it);};
  const signer=(n,label)=>add({k:'text',n,label,sign:eng&&eng.full_name});
  if(meta.guide){
    meta.fields.filter(f=>f.x&&f.n.startsWith('sig')).forEach((f,i)=>i%2?add({k:'text',n:f.n,label:'Received by: signature'+page(f.n)}):signer(f.n,'Issued by: signature'+page(f.n)));
    if(A.print_eng)add({k:'text',n:A.print_eng,label:'Issued by: print name'});
    (meta.guide.finish_items||[]).forEach(it=>{if(it.n===A.date)return;const x={...it,label:it.label+page(it.n)};if(/^issued by/i.test(it.label)&&eng)x.sign=eng.full_name;add(x);});
  }else{signer('sig.p0.1','Issued by: signature');add({k:'text',n:A.print_eng,label:'Issued by: print name'});add({k:'text',n:'sig.p0.2',label:'Received by: signature'});add({k:'text',n:'recv.print',label:'Received by: print name'});}
  const A_=meta.auto,dates=[];
  if(A_.date)dates.push({k:'date',n:A_.date,label:'Date (dd/mm/yyyy)'});
  if(A_.next_due)dates.push({k:'due',n:A_.next_due,label:'Next due before'});
  out.push({title:'Signatures, date and next due',items:[...fin,...dates]});
  return meta.flow?inOrder(meta,out,dates):out;
}
/* put the questions into the order held in forms/flow.json */
const itemId=it=>it.n||(it.names&&it.names[0])||((it.opts||[]).find(o=>o&&o.n)||{}).n;
function inOrder(meta,base,dates){
  const all=new Map(),add=it=>{const id=it.k==='h'?null:itemId(it);if(id&&!all.has(id))all.set(id,it);};
  dates.forEach(add);
  base.forEach(sec=>{if(sec.people)return;(sec.items||[]).forEach(add);(sec.table||[]).forEach(r=>r.items.forEach(add));});
  const used=new Set(),take=(id,labels)=>{const it=all.get(id);if(!it)return null;used.add(id);(it.names||[]).forEach(n=>used.add(n));return labels&&labels[id]?upgrade({...it,label:labels[id]}):it;};
  const out=[base[0]];
  meta.flow.forEach(f=>{
    if(f.rows){const table=f.rows.map((ids,i)=>({title:f.noun+' '+(i+1),items:ids.map(id=>take(id,f.labels)).filter(Boolean)}));out.push({title:f.title,noun:f.noun,table});}
    else{const items=f.ids.map(id=>take(id)).filter(Boolean);if(items.length)out.push({title:f.title,items,tickAll:items.some(x=>x.n==='chk.ecv')?1:0});}
  });
  const left=[...all.keys()].filter(id=>!used.has(id)).map(id=>all.get(id));
  if(left.length)out.push({title:'Anything else',items:left});
  return out;
}

/* ---------- controls ---------- */
const focusables=root=>[...root.querySelectorAll('input,textarea,[data-group] button[tabindex="0"],.tick')].filter(e=>e.offsetParent);
/* move on after an answer: down the column in the appliance grid, otherwise the next box */
function stepOn(from){
  const td=from.closest('td');
  if(td){let tr=td.parentNode.nextElementSibling;while(tr){const n=tr.children[td.cellIndex]&&focusables(tr.children[td.cellIndex])[0];if(n){n.focus();return;}tr=tr.nextElementSibling;}return;}
  const all=focusables($('.formcol')),i=all.findIndex(e=>from.contains(e)||e===from);if(i>=0&&all[i+1])all[i+1].focus();
}
/* a row of buttons that is one Tab stop and answers to the first letter */
function group(label,opts,current,choose,names,other){
  const row=el('div',{class:'opts','data-group':'1',role:'radiogroup','aria-label':label});
  const keys=opts.map(o=>String(o).trim().charAt(0).toLowerCase());
  const na=opts.findIndex(o=>/^n\/?a$/i.test(o));
  if(na>=0)keys[na]=opts.some((o,i)=>i!==na&&keys[i]==='n')?'a':'n';
  const unique=k=>keys.filter(x=>x===k).length===1;
  const btns=opts.map((o,i)=>{const b=el('button',{type:'button',class:'opt',role:'radio',text:o,title:unique(keys[i])?'Press '+keys[i].toUpperCase():o});b.onclick=()=>{choose(current()===i?-1:i);paint();b.focus();};row.append(b);return b;});
  function paint(){const c=current();btns.forEach((b,i)=>{b.classList.toggle('on',i===c);b.setAttribute('aria-checked',i===c);b.tabIndex=i===(c<0?0:c)?0:-1;});}
  row.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const k=e.key.toLowerCase();let i=unique(k)?keys.indexOf(k):-1;if(i<0&&k==='a')i=na;
    if(i>=0){e.preventDefault();choose(i);paint();stepOn(row);}
    else if(e.key==='Backspace'||e.key==='Delete'){e.preventDefault();choose(-1);paint();btns[0].focus();}
    else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const at=btns.indexOf(document.activeElement);btns[(at+(e.key==='ArrowRight'?1:opts.length-1))%opts.length].focus();}
    else if(e.key==='Enter'){e.preventDefault();document.activeElement.click();stepOn(row);}
    else if(other&&e.key.length===1&&e.key!==' '){e.preventDefault();other(e.key);}
  };
  paint();(names||[]).forEach(n=>watch(n,paint));return row;
}
function textInput(o){
  const inp=el(o.ml?'textarea':'input',o.ml?{rows:o.rows||2}:{type:'text'});
  inp.setAttribute('autocomplete','off');inp.setAttribute('aria-label',o.label||'Notes');
  if(o.list)inp.setAttribute('list',o.list);
  if(o.n)inp.dataset.n=o.n;
  inp.dataset.f=(o.names||[o.n]).join('|');
  const get=()=>o.get?o.get():val(o.n);
  inp.value=get();
  if(isNumberBox(o.n)){inp.readOnly=true;inp.title='The certificate number is given when you press Mark completed';}
  inp.oninput=()=>o.set?o.set(inp.value):setVal(o.n,inp.value);
  (o.names||[o.n]).forEach(n=>watch(n,()=>{if(document.activeElement!==inp)inp.value=get();}));
  inp.onblur=()=>{if(o.pc){const f=fmtPostcode(inp.value);if(f!==inp.value){inp.value=f;inp.oninput();}}if(o.after)o.after(inp);touch();};
  if(!o.ml)inp.onkeydown=e=>{if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();stepOn(inp);}};
  return inp;
}
function control(it){
  if(it.k==='pick'){
    const box=el('div',{'data-f':it.n});
    const known=()=>!val(it.n)||it.opts.some(o=>o[0]===val(it.n));
    const typed=first=>{box.textContent='';const i=textInput({n:it.n,label:it.label});box.append(i);if(first){i.value=first;setVal(it.n,first);i.focus();}};
    if(known())box.append(group(it.label,it.opts.map(o=>o[1]),()=>it.opts.findIndex(o=>o[0]===val(it.n)),i=>setVal(it.n,i<0?'':it.opts[i][0]),[it.n],typed));
    else typed();
    return box;
  }
  if(it.k==='choice'){const row=group(it.label,it.opts.map(o=>o.label||'?'),()=>it.opts.findIndex(o=>live.cert.vals[o.n]),i=>{it.opts.forEach((o,j)=>setVal(o.n,j===i?(o.x?'X':true):''));},it.opts.map(o=>o.n));row.dataset.f=it.opts.map(o=>o.n).join('|');return row;}
  if(it.k==='check'){
    const b=el('button',{type:'button',class:'tick','aria-label':it.label||'Tick','data-f':it.n});
    const paint=()=>{const on=!!live.cert.vals[it.n];b.textContent=on?'✓':'';b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);};
    b.onclick=()=>{setVal(it.n,live.cert.vals[it.n]?'':(it.x?'X':true));b.focus();};paint();watch(it.n,paint);return b;
  }
  if(it.k==='trio')return el('div',{class:'trio'},...it.names.map((n,i)=>textInput({n,label:it.label+', '+it.sub[i]})));
  if(it.k==='date'||it.k==='due')return dateControl(it);
  return textInput(it);
}
/* a signature box: type a name, or on a touch screen sign with a finger or pen */
function signControl(it){
  const box=el('div',{class:'signbox','data-f':it.n}),who=/received|customer/i.test(it.label)?'Customer signature':'Engineer signature';
  const open=()=>signPad(who,v=>setVal(it.n,v));
  let drawn=null,input=null;
  const paint=()=>{
    const v=val(it.n),ink=isInk(v);
    if(input&&!ink&&!drawn)return;
    drawn=ink?v:null;box.textContent='';input=null;
    if(ink)box.append(el('div',{class:'signed'},inkSvg(v,240,60)),el('div',{class:'bar'},canSign()?btn('Sign again','small',open):null,btn('Remove signature','small',()=>setVal(it.n,''))));
    else{input=textInput(it);box.append(input);if(canSign())box.append(el('div',{class:'bar'},btn('Sign on screen','small primary',open,'edit')));}
  };
  paint();watch(it.n,paint);return box;
}
function fieldGrid(items){
  const g=el('div',{class:'fields flow'});
  items.forEach(it=>{
    if(it.k==='h'){g.append(el('h4',{class:'full',text:it.label}));return;}
    if(it.k==='check'){const t=control(it);const l=el('span',{text:it.label||'Tick'});l.onclick=()=>t.click();g.append(el('div',{class:'checkrow'},t,l));return;}
    const wide=it.ml||it.k==='choice'||it.k==='pick'||(it.label||'').length>40;
    const f=el('div',{class:'f'+(wide?' full':'')+(it.k==='choice'||it.k==='pick'?' question':'')},el('span',{text:(it.label||'Notes')+(it.unit?' ('+it.unit+')':'')}),sigNames(live.meta).has(it.n)?signControl(it):control(it.ml?{...it,rows:4}:it));
    if(it.sign)f.append(btn('Sign as '+it.sign,'small',()=>setVal(it.n,it.sign)));
    g.append(f);
  });
  return g;
}

/* appliances (and other repeating rows) side by side */
function grid(meta,sec,box,added){
  box.textContent='';
  const cert=live.cert,rows=sec.table,used=rows.map((r,i)=>i).filter(i=>rowHas(rows[i])||added.has(i));
  if(!used.length){used.push(0);added.add(0);}
  const keyed=r=>{const seen={},m=new Map();r.items.filter(x=>x.k!=='h').forEach(x=>{const l=x.label||'';seen[l]=(seen[l]||0)+1;m.set(l+'#'+seen[l],x);});return m;};
  const maps=rows.map(keyed),longest=maps.reduce((a,b)=>b.size>a.size?b:a);
  const redraw=()=>grid(meta,sec,box,added);
  const mob=isMobile();
  if(mob&&!used.includes(box.current))box.current=used[0];
  const shown=mob?[box.current]:used;
  if(mob&&used.length>1)box.append(chipsRow(used.map(i=>[i,rows[i].title]),box.current,i=>{box.current=i;redraw();}));
  const t=el('table',{class:'appgrid'}),head=el('tr',{},el('th',{}));
  shown.forEach(i=>{
    const tools=el('div',{class:'coltools'});
    const mini=(text,fn)=>{const b=el('button',{type:'button',class:'btn small',text});b.onclick=fn;tools.append(b);};
    const passes=rows[i].items.filter(x=>x.k==='pick'&&x.opts.some(o=>o[0]==='Pass'));
    if(passes.length)mini('All pass',()=>passes.forEach(x=>setVal(x.n,'Pass')));
    if(i>0&&used.includes(i-1))mini(mob?'Copy previous':'Copy left',()=>{const from=maps[i-1];maps[i].forEach((x,k)=>{const s=from.get(k);if(!s)return;
      if(x.k==='choice')x.opts.forEach((o,j)=>setVal(o.n,s.opts[j]?cert.vals[s.opts[j].n]:''));
      else if(x.k==='trio')x.names.forEach((n,j)=>setVal(n,cert.vals[s.names[j]]));
      else setVal(x.n,cert.vals[s.n]);});added.add(i);redraw();});
    mini('Clear',async()=>{const names=allNames(rows[i].items,[]);if(names.some(n=>cert.vals[n])&&!await confirmX('Clear all details for '+rows[i].title+'?','Clear',true))return;names.forEach(n=>setVal(n,''));added.delete(i);redraw();});
    head.append(el('th',{},el('div',{text:rows[i].title}),tools));
  });
  t.append(head);
  longest.forEach((it,k)=>{
    const tr=el('tr',{},el('th',{scope:'row',text:it.label||''}));
    shown.forEach(i=>{const x=maps[i].get(k),td=el('td');if(x){td.append(control(x));if(x.none){const b=el('button',{type:'button',class:'link',text:'No defects',tabindex:'-1'});b.onclick=()=>setVal(x.n,'None');td.append(b);}}tr.append(td);});
    t.append(tr);
  });
  t.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||e.ctrlKey||e.metaKey||e.altKey)return;
    const order=[];for(let col=1;col<=shown.length;col++)t.querySelectorAll('tr').forEach(tr=>{const td=tr.children[col];if(td&&td.tagName==='TD')order.push(...focusables(td));});
    const i=order.indexOf(document.activeElement),next=i<0?null:order[i+(e.shiftKey?-1:1)];
    if(next){e.preventDefault();next.focus();}
  });
  if(!mob){t.style.minWidth=(190+used.length*175)+'px';t.style.maxWidth=(170+used.length*300)+'px';}
  box.append(el('div',{class:'gridwrap'},t));
  const bar=el('div',{class:'bar'});
  const free=rows.findIndex((r,i)=>!used.includes(i));
  if(free>=0)bar.append(btn('Add '+sec.noun.toLowerCase(),'small',()=>{added.add(free);box.current=free;redraw();const cells=box.querySelectorAll('tr:nth-child(2) td');const f=cells.length&&focusables(cells[mob?0:used.filter(u=>u<free).length])[0];if(f)f.focus();},'plus'));
  if(sec.noun==='Appliance'){
    const car=meta.auto.carry||[];
    const lv=car.length&&!rows.some(rowHas)?certs.filter(c=>c.id!==cert.id&&c.form_file===cert.form_file&&c.customer_id&&c.customer_id===cert.customer_id&&c.vals&&car.some(n=>c.vals[n])).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0]:null;
    if(lv)bar.append(btn('Use appliances from last visit'+(lv.undated?'':' ('+fmtD(lv.date)+')'),'small primary',()=>{car.forEach(n=>{if(lv.vals[n])setVal(n,lv.vals[n]);});toast("Copied. Now enter this visit's checks.");redraw();},'renew'));
  }
  bar.append(el('span',{class:'muted',text:'Up to '+rows.length+' on this form'}));
  box.append(bar);
}

function peopleSection(meta,sec){
  const A=meta.auto,box=el('div',{class:'people'});
  const person=(title,o,tools)=>{
    if(!o)return;const g=el('div',{class:'fields two'});
    const one=(label,n,x)=>{if(n)g.append(el('label',{class:'f'+((x&&x.full)?' full':'')},el('span',{text:label}),textInput({n,label:title+' '+label,...x})));};
    one('Name',o.name,{full:!o.co});one('Company',o.co);
    if(o.a&&o.a.length)g.append(el('label',{class:'f full'},el('span',{text:'Address'}),textInput({ml:1,rows:Math.min(4,o.a.length),label:title+' Address',names:o.a,get:()=>getLines(o.a),set:v=>setLines(o.a,v)})));
    one('Postcode',o.pc,{pc:1});one('Phone',o.tel);
    box.append(el('div',{},el('div',{class:'subhead'},el('h4',{text:title}),tools),g));
  };
  person('Customer / landlord',A.cus);
  const same=A.job&&A.cus?btn('Same as customer','small',()=>{const c=A.cus,j=A.job;setVal(j.name,val(c.name));setLines(j.a,getLines(c.a));setVal(j.pc,val(c.pc));setVal(j.tel,val(c.tel));}):null;
  person('Job address / site',A.job,same);
  const wrap=el('div',{},box);
  if(sec.extra.length)wrap.append(fieldGrid(sec.extra));
  const c=A.co;
  if(c){
    const g=el('div',{class:'fields two'});
    [['Engineer',c.eng],['Company',c.name],['Gas Safe reg no.',c.gs],['ID card no.',c.id],['Postcode',c.pc],['Phone',c.tel]].forEach(([l,n])=>{if(n)g.append(el('label',{class:'f'},el('span',{text:l}),textInput({n,label:'Your '+l})));});
    if(c.a&&c.a.length)g.append(el('label',{class:'f full'},el('span',{text:'Address'}),textInput({ml:1,rows:3,label:'Your address',names:c.a,get:()=>getLines(c.a),set:v=>setLines(c.a,v)})));
    wrap.append(el('details',{},el('summary',{text:'Your details (filled in automatically): '+([val(c.eng),val(c.name)].filter(Boolean).join(', ')||'not set up yet')}),g));
  }
  return wrap;
}
/* the date of the visit moves the next due date with it; the due date has shortcut buttons */
function dateControl(it){
  const A=live.meta.auto;
  const check=i=>i.classList.toggle('err',!!i.value&&!parseD(i.value));
  if(it.k==='date'){
    let before=parseD(val(it.n));
    const field=textInput({n:it.n,label:'Date',after:i=>{check(i);const now=parseD(i.value);if(A.next_due&&before&&now&&parseD(val(A.next_due))===addMonths(before,12))setVal(A.next_due,fmtD(addMonths(now,12)));before=now||before;}});
    return el('div',{class:'bar due'},field,btn('Today','',()=>setVal(it.n,fmtD(today()))));
  }
  const box=el('div',{class:'bar due'},textInput({n:it.n,label:'Next due before',after:check}));
  [12,6].forEach(m=>box.append(btn('+'+m+' months','',()=>{const from=A.date?parseD(val(A.date)):today();if(!from){toast('Enter the date first, then this counts on from it',true);return;}setVal(it.n,fmtD(addMonths(from,m)));})));
  return box;
}

/* ---------- the page itself: live preview, or form view you can type on ---------- */
const measure=document.createElement('canvas').getContext('2d');
function buildPages(meta,editable){
  const wrap=el('div',{class:'pages'});
  const pct=(a,b)=>(a/b*100).toFixed(3)+'%';
  const els=[];
  meta.pages.forEach((pg,pi)=>{
    const page=el('div',{class:'fpage'});page.style.aspectRatio=pg.w+' / '+pg.h;page.style.backgroundImage="url('forms/"+pg.img+"')";
    const place=(e,r)=>{e.style.left=pct(r[0],pg.w);e.style.top=pct(r[1],pg.h);e.style.width=pct(r[2],pg.w);e.style.height=pct(r[3],pg.h);};
    const size=pt=>(pt/pg.w*100).toFixed(3)+'cqw';
    meta.fields.filter(f=>f.p===pi).sort((a,b)=>Math.round(a.r[1]/5)-Math.round(b.r[1]/5)||a.r[0]-b.r[0]).forEach(f=>{
      const r=f.r,tall=f.ml&&r[3]>20,sig=f.x&&f.n.startsWith('sig');let e,paint;
      if(f.t==='c'){
        e=el(editable?'button':'div',editable?{type:'button',class:'pf box','aria-label':f.l||'Tick box'}:{class:'pf box'});e.style.fontSize=size(Math.min(r[2],r[3]));
        paint=()=>{e.textContent=live.cert.vals[f.n]?'✓':'';};
        if(editable)e.onclick=()=>setVal(f.n,!live.cert.vals[f.n]);
      }else{
        const fit=text=>{let s=sig?Math.min(18,r[3]*0.7):tall?8:Math.min(r[3]*0.72,10);
          if(!tall){measure.font=(sig?'italic ':'')+'100px '+(sig?'Times New Roman, serif':'Helvetica, Arial, sans-serif');const w=measure.measureText(text).width/100;while(s>3&&w*s>r[2]-3)s-=.4;}
          e.style.fontSize=size(s);};
        if(editable){
          e=el(tall?'textarea':'input',tall?{}:{type:'text'});e.className='pf in';e.readOnly=isNumberBox(f.n);e.setAttribute('autocomplete','off');e.setAttribute('aria-label',f.l||f.n);e.dataset.n=f.n;
          paint=()=>{if(document.activeElement!==e)e.value=val(f.n);fit(e.value);};
          e.oninput=()=>{fit(e.value);setVal(f.n,e.value);};e.onblur=()=>touch();
          if(!tall)e.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.ctrlKey&&!ev.metaKey){ev.preventDefault();const n=els[els.indexOf(e)+1];if(n)n.focus();}};
        }else{
          e=el('div',{class:'pf txt'+(tall?' tall':'')});
          paint=()=>{e.textContent=val(f.n);fit(val(f.n));};
        }
        if(sig)e.classList.add('sig');
      }
      let tap=null;
      if(sigNames(meta).has(f.n)){
        const text=paint,open=()=>signPad('Signature',v=>setVal(f.n,v));
        const mark=el(editable?'button':'div',editable?{type:'button',class:'pf mark','aria-label':'Signature, press to sign again'}:{class:'pf mark'});
        place(mark,r);if(editable)mark.onclick=open;
        if(editable&&canSign()){tap=btn('Sign','pf tap',open);place(tap,[r[0]+r[2]-34,r[1]+1,33,Math.min(r[3]-2,14)]);tap.style.fontSize=size(7);}
        paint=()=>{const v=val(f.n),ink=isInk(v);mark.textContent='';mark.hidden=!ink;e.hidden=ink;if(tap)tap.hidden=ink;if(ink)mark.append(inkSvg(v,r[2],r[3]));else text();};
        page.append(mark);
      }
      if(f.cover){ /* the wider certificate number box */
        const white=el('div',{class:'pf cover'});place(white,f.cover);
        const lab=el('div',{class:'pf numlabel',text:'Record no.'});lab.style.left=pct(f.label.x,pg.w);lab.style.top=pct(r[1]+r[3]-f.label.size-1,pg.h);lab.style.fontSize=size(f.label.size);
        const line=el('div',{class:'pf numline'});place(line,[r[0],r[1]+r[3],r[2],.5]);
        page.append(white,lab,line);
      }
      place(e,r);paint();watch(f.n,paint);page.append(e);els.push(e);if(tap)page.append(tap);
    });
    drawLogo(page,pg);
    const mark=stampText(live.cert);if(mark)page.append(el('div',{class:'pf stamp','aria-hidden':'true',text:mark}));
    wrap.append(page);
  });
  return wrap;
}
/* your logo and company name, placed exactly as they are in the PDF */
function drawLogo(page,pg){
  const co=issuingCompany(live.cert),url=co===company?companyLogoUrl():co.logo?'data:'+co.logo_mime+';base64,'+live.cert.issuer.logo:null,name=sanitise(co.company_name||'');if(!url&&!name)return;
  const z=zoneFor(pg.w,pg.h),pct=(a,b)=>(a/b*100).toFixed(3)+'%';
  const draw=ar=>{
    const mw=(t,s)=>{measure.font='bold '+s+'px Helvetica, Arial, sans-serif';return measure.measureText(t).width;};
    layoutZone(z.w,z.h,ar,name,mw).forEach(o=>{
      let e;
      if(o.t==='img'){e=el('img',{src:url,class:'pf',alt:''});e.style.width=pct(o.w,pg.w);e.style.height=pct(o.h,pg.h);e.style.left=pct(z.x+o.x,pg.w);e.style.top=pct(z.top+o.y,pg.h);}
      else{e=el('div',{class:'pf coname',text:o.text});e.style.left=pct(z.x+o.cx,pg.w);e.style.top=pct(z.top+o.base-o.size*0.82,pg.h);e.style.fontSize=(o.size/pg.w*100)+'cqw';}
      page.append(e);
    });
  };
  if(url){const im=new Image();im.onload=()=>draw(im.naturalWidth/im.naturalHeight);im.src=url;}else draw(0);
}

/* show where the box you are in sits on the preview: ring it and fade the rest of the page */
const SVGNS='http://www.w3.org/2000/svg';
const svgEl=(tag,at)=>{const e=document.createElementNS(SVGNS,tag);for(const k in at)e.setAttribute(k,at[k]);return e;};
/* boxes that sit together (Yes / No / N/A, lines of an address) get one ring */
function joinBoxes(list){
  const out=list.map(r=>[r[0]-2,r[1]-2,r[0]+r[2]+2,r[1]+r[3]+2]);
  for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){
    const a=out[i],b=out[j];
    const sameRow=Math.abs(a[1]-b[1])<5&&Math.max(a[0],b[0])-Math.min(a[2],b[2])<45;
    const stacked=Math.min(a[2],b[2])-Math.max(a[0],b[0])>10&&Math.max(a[1],b[1])-Math.min(a[3],b[3])<4;
    if(sameRow||stacked){out[i]=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];out.splice(j,1);j=i;}
  }
  return out;
}
function spotlight(area,meta,names){
  area.querySelectorAll('svg.spot').forEach(e=>e.remove());
  const want=new Set(names),found=meta.fields.filter(f=>want.has(f.n));
  if(!found.length)return;
  area.last=names;
  let first=null,box=null,paper=null;
  area.querySelectorAll('.fpage').forEach((page,pi)=>{
    const pg=meta.pages[pi],boxes=joinBoxes(found.filter(f=>f.p===pi).map(f=>f.r));
    const svg=svgEl('svg',{class:'spot',viewBox:'0 0 '+pg.w+' '+pg.h,preserveAspectRatio:'none','aria-hidden':'true'});
    const at=b=>({x:b[0],y:b[1],width:b[2]-b[0],height:b[3]-b[1],rx:2});
    const mask=svgEl('mask',{id:'spot'+pi,maskUnits:'userSpaceOnUse',x:0,y:0,width:pg.w,height:pg.h});
    mask.append(svgEl('rect',{width:pg.w,height:pg.h,fill:'#fff'}),...boxes.map(b=>svgEl('rect',{...at(b),fill:'#000'})));
    svg.append(mask,svgEl('rect',{width:pg.w,height:pg.h,fill:'#fff','fill-opacity':.5,mask:'url(#spot'+pi+')'}));
    boxes.forEach(b=>{const ring=svgEl('rect',{...at(b),class:'ring'});svg.append(ring);if(!first){first=ring;box=b;paper=pg;}});
    page.append(svg);
  });
  showBox(area,first,box,paper);
}
/* zoom the preview in on the ringed box (unless "Zoom to fit" is chosen) and bring it into view,
   without moving the rest of the screen */
function showBox(area,ring,box,paper){
  const pages=area.querySelector('.pages'),fit=ls.get('prevfit')==='1';
  /* about 1.5 screen dots per point of paper, but never so big that a wide box will not fit */
  const z=fit?1:Math.max(1,Math.min(3.5,1.5*paper.w/area.clientWidth,.9*paper.w/(box[2]-box[0])));
  pages.style.width=(z*100)+'%';
  const r=ring.getBoundingClientRect(),v=area.getBoundingClientRect();
  const seen=Math.min(v.bottom,window.innerHeight)-v.top;
  if(!fit){area.scrollLeft+=r.left+r.width/2-v.left-area.clientWidth/2;area.scrollTop+=r.top+r.height/2-v.top-seen/2;}
  else if(r.top<v.top+10||r.bottom>v.top+seen-10)area.scrollTop+=r.top-v.top-seen/3;
}
function zoomButton(area,meta){
  const b=btn('','small',()=>{
    ls.set('prevfit',ls.get('prevfit')==='1'?'0':'1');paint();
    const ringed=!!area.querySelector('svg.spot');
    if(ls.get('prevfit')==='1'){area.querySelector('.pages').style.width='100%';area.scrollLeft=0;}
    if(area.last){spotlight(area,meta,area.last);if(!ringed)area.querySelectorAll('svg.spot').forEach(e=>e.remove());}
  },'zoom');
  const paint=()=>{b.lastChild.textContent=ls.get('prevfit')==='1'?'Zoom to box':'Zoom to fit';};
  b.onmousedown=e=>e.preventDefault(); /* stay in the box you were filling in */
  paint();return b;
}
function hideButton(area,meta){
  const b=btn('','small',()=>{ls.set('prevhide',ls.get('prevhide')==='1'?'0':'1');paint();if(area.last&&area.querySelector('svg.spot'))spotlight(area,meta,area.last);});
  const paint=()=>{const off=ls.get('prevhide')==='1';b.textContent=off?'Show form':'Hide';area.classList.toggle('off',off);};
  b.onmousedown=e=>e.preventDefault();
  paint();return b;
}
function followFocus(formcol,preview,meta){
  formcol.addEventListener('focusin',e=>{
    let t=e.target.closest('[data-f]');
    if(!t){const near=e.target.closest('.f,td,.checkrow');t=near&&near.querySelector('[data-f]');}
    spotlight(preview,meta,t?t.dataset.f.split('|'):[]);
  });
  formcol.addEventListener('focusout',e=>{if(!formcol.contains(e.relatedTarget))spotlight(preview,meta,[]);});
}

/* ---------- the screen ---------- */
const addedRows=new Map();
async function renderEntry(root,id){
  if(live)await saveCertNow();
  const cert=certs.find(c=>c.id===id);
  if(!cert){live=null;toast('That certificate no longer exists',true);return go('certificates');}
  const meta=(await getMeta())[cert.form_file];
  if(!meta){toast('This form cannot be filled in the app',true);return go('certificates');}
  if(route().page!=='cert'||+route().id!==id)return;
  cert.vals=cert.vals||{};
  const keepY=live&&live.cert.id===id?window.scrollY:0;
  live={cert,meta,sig:null,dirty:false};view={els:new Map()};
  root.textContent='';
  const formView=(ls.get('view')||'quick')==='form';

  const title=el('h1'),sub=el('p'),issued=isIssued(cert);
  const headText=()=>{title.textContent=cert.form_name;sub.textContent=[cert.cert_no||certLabel(cert)+', number given at Mark completed',cert.customer_name||'(no customer yet)',statusText(cert),issued?'locked':'saved automatically'].filter(Boolean).join(' · ');};
  live.onSaved=headText;
  /* the same row of buttons goes at the top and, on Quick entry, again at the bottom */
  const actions=()=>{
    let main,extra=null;
    if(!issued){
      main=btn('Mark completed','primary',async()=>{main.disabled=true;try{await completeCert(cert,meta);}finally{main.disabled=false;}},'check');
      extra=btn('','icon',async()=>{if(await deleteCert(cert))go('certificates');},'trash');extra.setAttribute('aria-label','Delete this draft');extra.title='Delete this draft';
    }else{
      main=cert.replaced_by?btn('Open replacement','primary',()=>openNumber(cert.replaced_by,cert.replaced_by_ref),'file'):btn(cert.status==='void'?'Reissue':'Amend','primary',async()=>{
        try{await saveCertNow();go('cert/'+await amendCert(cert));}catch(e){console.error(e);toast('Could not do that: '+e.message,true);}},'edit');
      if(cert.status!=='void')extra=btn('Void','danger',()=>askVoid(cert),'x');
    }
    const own=OWN_NUMBER&&!issued?btn(cert.own_no?'Change number':'Own number','',()=>askOwnNumber(cert,meta),'edit'):null;
    return el('div',{class:'bar actions'},
      btn('Back','',()=>history.length>1?history.back():go('certificates'),'back'),
      btn(formView?'Quick entry':'Form view','',async()=>{await saveCertNow();ls.set('view',formView?'quick':'form');render();},formView?'edit':'file'),
      btn('View PDF','',()=>viewPdf(cert),'file'),btn('Print','',()=>viewPdf(cert,true),'print'),btn('Save PDF','',()=>savePdf(cert),'folder'),own,main,extra);
  };
  const head=el('header',{class:'pagehead entry'},el('div',{},title,sub),actions());
  headText();
  root.append(head);
  root.append(...stateNotes(cert));
  warnAttach(cert,head);
  root.append(photoCard(cert));
  const dl=(i,values)=>{const d=el('datalist',{id:i});[...new Set(values)].forEach(v=>d.append(el('option',{value:v})));root.append(d);};
  const used=k=>certs.flatMap(c=>Object.entries(c.vals||{}).filter(([n])=>n.endsWith('.'+k)).map(([,v])=>v)).filter(v=>typeof v==='string'&&v);
  dl('dl_loc',LOCS.concat(used('location')));dl('dl_type',TYPES.concat(used('type')));dl('dl_make',used('make').sort());

  if(formView){
    const zk=isMobile()?'zoomMobile':'zoom';
    let zoom=+ls.get(zk)||(isMobile()?2.6:1.4);
    const holder=el('div',{class:'formview'}),inner=buildPages(meta,true);
    const setZoom=z=>{zoom=Math.max(1,Math.min(isMobile()?4:3,z));inner.style.width=(zoom*100)+'%';ls.set(zk,zoom);};
    setZoom(zoom);holder.append(inner);inner.inert=issued;
    root.append(refsCard(cert));
    root.append(el('div',{class:'bar'},btn('Smaller','small',()=>setZoom(zoom-.2)),btn('Bigger','small',()=>setZoom(zoom+.2),'zoom'),btn('Fit width','small',()=>setZoom(1)),el('span',{class:'muted',text:'Every box on the form. Tab or Enter moves to the next one.'})),holder);
  }else{
    const formcol=el('div',{class:'formcol'}),index=el('nav',{class:'chips','aria-label':'Sections'});
    formcol.append(index);
    sections(cert,meta).forEach((sec,si)=>{
      const s=el('section',{class:'card sec'},el('div',{class:'cardhead'},el('h2',{text:(si+1)+' · '+sec.title})));
      const pad_=el('div',{class:'pad'});s.append(pad_);
      if(sec.people)pad_.append(peopleSection(meta,sec));
      else if(sec.table){const box=el('div'),key=cert.id+':'+si;if(!addedRows.has(key))addedRows.set(key,new Set());pad_.append(box);grid(meta,sec,box,addedRows.get(key));}
      else{pad_.append(fieldGrid(sec.items));if(sec.items.some(x=>sigNames(meta).has(x.n)))pad_.append(el('p',{class:'muted',text:canSign()?'Tap Sign on screen, or type a name instead.':'A typed signature appears in italics on the form.'}));if(sec.tickAll)s.firstChild.append(btn('Tick all','small',()=>sec.items.filter(x=>x.k==='check').forEach(x=>setVal(x.n,true)),'check'));}
      const link=el('button',{type:'button',class:'chip',text:sec.title,tabindex:'-1'});link.onclick=()=>{s.scrollIntoView({block:'start'});const f=focusables(s)[0];if(f)f.focus({preventScroll:true});};
      pad_.inert=issued;if(issued)s.querySelectorAll('.cardhead .btn').forEach(b=>b.remove());
      index.append(link);formcol.append(s);
    });
    formcol.append(refsCard(cert),actions());
    formcol.append(el('p',{class:'muted',text:'Tab: next box. Enter: down. In a button row press the first letter (Y, N, P, F, A for N/A). '+MOD+'+Enter: next section. '+MOD+'+S: save PDF. '+MOD+'+P: print.'}));
    const area=el('div',{class:'previewscroll'},buildPages(meta,false));
    const preview=el('aside',{class:'previewcol'},el('div',{class:'subhead'},el('h2',{text:'Live preview'}),el('div',{class:'bar tight'},isMobile()?hideButton(area,meta):null,zoomButton(area,meta),btn('Enlarge','small',()=>sheet(cert.form_name,(sh,close)=>{
      const keep=view.els;view.els=new Map();const big=buildPages(meta,false);view.els=keep;sh.append(el('div',{class:'bigpages'},big),el('div',{class:'bar end'},btn('Close','primary',close)));
    },true),'zoom'))),area,
    el('p',{class:'muted',text:folder.dir?'Saves to: '+folder.dir.name+' / Certificates / '+customerFolder(cert):'No folder chosen: Save PDF goes to your Downloads folder.'}));
    root.append(el('div',{class:'entrysplit'},formcol,preview));
    followFocus(formcol,area,meta);
  }
  if(keepY)window.scrollTo(0,keepY);
}
/* jump to another certificate by its number */
function openNumber(no,ref){const c=certs.find(x=>ref&&x.created===ref)||certs.find(x=>x.cert_no===no);if(c)go('cert/'+c.id);else toast('Certificate '+no+' is not on this device',true);}
function stateNotes(cert){
  const out=[],note=(cls,text,button)=>out.push(el('div',{class:'statenote '+cls,role:'status'},el('span',{text}),button));
  const link=(no,ref,label)=>btn(label,'small',()=>openNumber(no,ref));
  if(cert.status==='void')note('void','VOID. '+(cert.void_reason||'')+' (voided '+fmtD(cert.voided_at)+(cert.voided_by?' by '+cert.voided_by:'')+'). The number stays used.');
  else if(cert.status==='amended')note('amended','Replaced by '+cert.replaced_by+'. Give people the new one.');
  else if(cert.status==='completed')note('done','Completed'+(cert.issued_at?' '+fmtD(cert.issued_at):'')+(cert.issued_by?' by '+cert.issued_by:'')+'. Locked: to correct it press Amend, to cancel it press Void.');
  if(cert.status==='void'&&cert.replaced_by)note('amended','Reissued as '+cert.replaced_by+'.',link(cert.replaced_by,cert.replaced_by_ref,'Open it'));
  if(cert.amends)note('amended',(isIssued(cert)?'Replaces ':'This draft will replace ')+cert.amends+'.'+(isIssued(cert)?'':' It gets its own number when completed. Signatures need signing again.'),link(cert.amends,cert.amends_ref,'Open the original'));
  if(cert.own_no&&!isIssued(cert))note('amended','Number '+cert.cert_no+' was typed by the engineer.');
  return out;
}
/* BETA override: a warning first, then the engineer's own number. Drafts only. */
function askOwnNumber(cert,meta){
  const apply=async no=>{
    cert.cert_no=no;
    if(no){const eng=users.find(u=>u.id===cert.engineer_id);Object.assign(cert,{own_no:true,own_no_at:new Date().toISOString(),own_no_by:(eng&&eng.full_name)||''});}
    else{delete cert.own_no;delete cert.own_no_at;delete cert.own_no_by;}
    numberBoxes(meta).forEach(b=>cert.vals[b]=no||'DRAFT');
    live.dirty=true;await saveCertNow();render();
  };
  const typeIt=()=>sheet('Your own number',(sh,close)=>{
    const i=el('input',{type:'text',value:cert.own_no?cert.cert_no:'',maxlength:'25',autocomplete:'off',autocapitalize:'characters','aria-label':'Certificate number'});
    const use=btn('Use this number','primary',async()=>{
      const no=cleanOwnNo(i.value);if(!no||no==='DRAFT'){toast('Type a number',true);i.focus();return;}
      const same=sameNumber(cert,no)[0];
      if(same&&!await confirmX(no+' is already on a '+same.form_name+' for '+(same.customer_name||'no customer')+'. Two certificates with one number can look like one was swapped or faked. The engineer is responsible if you use it again.','Use it anyway',true))return;
      close();await apply(no);toast('Number set: '+no);
    });
    sh.append(labelled('Certificate number',i),el('div',{class:'bar end'},cert.own_no?btn('Use automatic number','',async()=>{close();await apply('');}):null,btn('Cancel','',close),use));
    i.focus();
  });
  sheet('Typing your own number is not advised',(sh,close)=>{
    const tick=el('input',{type:'checkbox'}),next=btn('Continue','primary',()=>{close();typeIt();});
    next.disabled=true;tick.onchange=()=>next.disabled=!tick.checked;
    sh.append(el('p',{text:'This is available during the beta test. Before you use it:'}),
      el('ul',{},...['Two certificates could get the same number. In a dispute that can look like one was swapped or faked.',
        'The app cannot check numbers used on paper, or on a device that has not synced.',
        'It may be harder to find the right certificate later.'].map(t=>el('li',{text:t}))),
      el('p',{text:'It is the engineer\u2019s choice and the engineer\u2019s responsibility.'}),
      el('label',{class:'chk big'},tick,'I understand and accept that responsibility'),
      el('div',{class:'bar end'},btn('Cancel','',close),next));
  });
}
/* your own job reference, and any number a scheme or authority gives you. Not printed, and can be added at any time. */
function refsCard(cert){
  const one=(label,key)=>{const i=el('input',{type:'text',value:cert[key]||'',maxlength:'60',autocomplete:'off'});i.oninput=()=>{cert[key]=i.value;touch();};i.onblur=()=>saveCertNow();return el('label',{class:'f'},el('span',{text:label}),i);};
  return el('section',{class:'card refs'},el('div',{class:'cardhead'},el('h2',{text:'Your references (not printed)'})),el('div',{class:'pad'},el('div',{class:'fields two'},one('Job reference','job_ref'),one('Scheme or official reference','scheme_ref'))));
}
async function completeCert(cert,meta){
  const A=meta.auto,gaps=[];
  if(A.date&&!parseD(cert.vals[A.date]))gaps.push('the date');
  if(A.next_due&&!parseD(cert.vals[A.next_due]))gaps.push('the next due date (without it there is no reminder)');
  const left=openWarnings(cert,true);
  if(left.length&&!await confirmX(left.length+' warning'+(left.length===1?'':'s')+' not dealt with: '+left.slice(0,4).map(w=>(w.row?w.row+': ':'')+w.msg).join('  |  ')+(left.length>4?'  | and more':'')+'  Mark as completed anyway?','Mark completed'))return;
  if(!cert.cert_no&&!await needPrefix())return;
  if(!await confirmX((gaps.length?'Still blank: '+gaps.join(' and ')+'. ':'')+(cert.own_no?'Number '+cert.cert_no+' was typed by the engineer'+(sameNumber(cert,cert.cert_no).length?' and is ALREADY USED on another certificate':'')+'. ':'')+'After this the certificate is locked: it cannot be edited or deleted, only amended or voided. '+RECORD_ONLY+' Complete it now?','Mark completed'))return;
  live.dirty=true;await saveCertNow();
  try{await lockNumber(cert,meta);}catch(e){console.error(e);return toast('Could not number it: '+e.message,true);}
  toast('Completed. Certificate number '+cert.cert_no);render();
}
function askVoid(cert){
  sheet('Void '+cert.cert_no,(sh,close)=>{
    const why=el('textarea',{rows:'3',maxlength:'300','aria-label':'Why it is being voided'});
    const go_=btn('Void it','danger solid',async()=>{
      if(!why.value.trim()){toast('Say why it is being voided',true);why.focus();return;}
      go_.disabled=true;
      try{await saveCertNow();await voidCert(cert,why.value);close();toast('Certificate voided');render();}catch(e){console.error(e);toast('Could not void it: '+e.message,true);go_.disabled=false;}
    });
    sh.append(el('p',{text:'The certificate is kept and marked VOID. Its number is never used again. This cannot be undone. If a customer already has a copy, tell them.'}),labelled('Why is it being voided?',why),el('div',{class:'bar end'},btn('Cancel','',close),go_));
    why.focus();
  });
}
function nextSection(){
  const cards=[...document.querySelectorAll('.formcol .sec')];if(!cards.length)return;
  const cur=cards.findIndex(c=>c.contains(document.activeElement)),n=cards[cur+1]||cards[0];
  n.scrollIntoView({block:'start'});const f=focusables(n)[0];if(f)f.focus({preventScroll:true});
}
