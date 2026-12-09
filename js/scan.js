"use strict";
/* Scan last year's paper certificate (a camera picture, a picture file or a PDF), read it on this device, let the engineer
   check what was found, then save it on the customer and start a new certificate with the customer and appliances filled in.
   Only printed or typed certificates are accepted. Readings, results, dates and signatures are never copied. Nothing is sent anywhere. */

const OCR_DIR='lib/ocr/',PDFJS_DIR='lib/pdfjs/';
const TYPE_WORDS={boiler:'Boiler',combi:'Boiler','combination boiler':'Boiler','back boiler':'Back boiler',fire:'Gas fire','gas fire':'Gas fire',cooker:'Cooker',hob:'Hob',oven:'Oven','water heater':'Water heater',heater:'Water heater','warm air':'Warm air unit',range:'Range cooker',fridge:'Fridge'};
const MAKES=['Worcester','Vaillant','Baxi','Ideal','Glow-worm','Glowworm','Potterton','Viessmann','Valor','Beko','Belling','Stoves','Indesit','Hotpoint','Zanussi','Bosch','Main','Alpha','Biasi','Ferroli','Vokera','Intergas','Remeha','Heatline','Keston','Flavel','Crystal','Gazco','Evonic','Burley','Parkray','Rangemaster','Leisure','Falcon','New World','Creda','Cannon','Ariston','Atag','Navien','Warmflow','Grant','Saunier Duval','Halstead','Sime','Johnson','Raleigh','Ravenheat','Chaffoteaux','Thorn','Hunter','Veissmann'];
const LOCATION_WORDS=['kitchen','lounge','living room','sitting room','dining room','bathroom','bedroom','hall','hallway','utility','utility room','garage','airing cupboard','loft','cupboard','landing','conservatory','cellar','basement','porch','boiler room','plant room','shower room','study','store','office'];
const FORM_HINTS=[[/gas safety record|landlord.*safety|cp12/i,'Gas-Safety-Record-Template.pdf'],[/service record/i,'Gas-Service-Record-Template.pdf'],[/commissioning/i,'Gas-Commissioning-Installation-Record.pdf'],[/lpg/i,'LPG-Safety-Record-Template.pdf'],[/catering|cp42/i,'Commercial-Catering-Inspection-Record.pdf'],[/fumes|co investigation/i,'Fumes-CO-Investigation-Report.pdf']];
const POSTCODE_RE=/\b([A-Z]{1,2}[0-9][A-Z0-9]?)\s?([0-9][A-Z]{2})\b/i;

/* ---------- reading ---------- */
let ocrWorker=null;
async function ocrReady(say){
  if(ocrWorker)return ocrWorker;
  say('Getting the reading tool ready (the first time it downloads about 12 MB, then it works offline)…');
  await loadScript(OCR_DIR+'tesseract.min.js');
  ocrWorker=await Tesseract.createWorker('eng',1,{workerPath:OCR_DIR+'worker.min.js',corePath:OCR_DIR,langPath:OCR_DIR,workerBlobURL:false,gzip:true,cacheMethod:'none'});
  return ocrWorker;
}
function whiteLines(cv){
  /* rubs out the long thin lines of table borders so the words inside them can be read */
  const g=cv.getContext('2d'),w=cv.width,h=cv.height,id=g.getImageData(0,0,w,h),d=id.data,dark=new Uint8Array(w*h);
  let sum=0;for(let i=0;i<w*h;i++){const v=(d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11);dark[i]=v;sum+=v;}
  const mean=sum/(w*h),th=Math.min(170,mean*.72),bin=new Uint8Array(w*h);for(let i=0;i<w*h;i++)bin[i]=dark[i]<th?1:0;
  const minRun=Math.round(Math.max(w,h)/45),erase=new Uint8Array(w*h);
  for(let y=0;y<h;y++){let run=0;for(let x=0;x<=w;x++){if(x<w&&bin[y*w+x])run++;else{if(run>=minRun)for(let k=x-run;k<x;k++)erase[y*w+k]=1;run=0;}}}
  for(let x=0;x<w;x++){let run=0;for(let y=0;y<=h;y++){if(y<h&&bin[y*w+x])run++;else{if(run>=minRun)for(let k=y-run;k<y;k++)erase[k*w+x]=1;run=0;}}}
  for(let i=0;i<w*h;i++){const v=erase[i]?255:(bin[i]?0:255);d[i*4]=d[i*4+1]=d[i*4+2]=v;d[i*4+3]=255;}
  g.putImageData(id,0,0);return cv;
}
async function imageToCanvas(blobOrCanvas){
  let bmp=blobOrCanvas;if(!(blobOrCanvas instanceof HTMLCanvasElement))bmp=await createImageBitmap(blobOrCanvas,{imageOrientation:'from-image'});
  const long=Math.max(bmp.width,bmp.height),sc=long<2200?2200/long:(long>3400?3400/long:1);
  const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*sc);cv.height=Math.round(bmp.height*sc);
  const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(bmp,0,0,cv.width,cv.height);if(bmp.close)bmp.close();return cv;
}
async function wordsFromOcr(cv,say){
  const wk=await ocrReady(say);say('Reading the certificate…');
  const small=cv;const clean=whiteLines(await imageToCanvas(small));
  const blob=await new Promise(r=>clean.toBlob(r,'image/png'));
  const{data}=await wk.recognize(blob,{},{blocks:true});
  const words=[];
  (data.blocks||[]).forEach(b=>(b.paragraphs||[]).forEach(p=>(p.lines||[]).forEach(l=>(l.words||[]).forEach(w=>{const t=(w.text||'').trim();if(t)words.push({t,x0:w.bbox.x0,y0:w.bbox.y0,x1:w.bbox.x1,y1:w.bbox.y1,c:w.confidence});}))));
  return{words,w:clean.width,h:clean.height};
}
async function wordsFromPdf(file,say){
  say('Opening the PDF…');
  await loadScript(PDFJS_DIR+'pdf.min.js');pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS_DIR+'pdf.worker.min.js';
  const doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const page=await doc.getPage(1),vp=page.getViewport({scale:1}),tc=await page.getTextContent();
  const words=[];
  tc.items.forEach(it=>{const t=(it.str||'').trim();if(!t)return;const x=it.transform[4],y=vp.height-it.transform[5],h=Math.abs(it.transform[3])||it.height||10;
    /* split a text piece into words, sharing its width by letters */
    const parts=it.str.split(/(\s+)/);let off=0;const per=it.width/Math.max(1,it.str.length);
    parts.forEach(p=>{if(p.trim()){words.push({t:p.trim(),x0:x+off*per,y0:y-h,x1:x+(off+p.length)*per,y1:y,c:100});}off+=p.length;});});
  const chars=words.reduce((a,w)=>a+w.t.length,0);
  if(chars>=150)return{words,w:vp.width,h:vp.height,source:'pdf'};
  /* a scanned PDF has no text: draw the page and read it like a picture */
  const vp2=page.getViewport({scale:3.2}),cv=document.createElement('canvas');cv.width=vp2.width;cv.height=vp2.height;
  await page.render({canvasContext:cv.getContext('2d'),viewport:vp2}).promise;
  const r=await wordsFromOcr(cv,say);r.source='ocr';return r;
}
async function readDocument(file,say){
  if(/pdf/i.test(file.type)||/\.pdf$/i.test(file.name))return wordsFromPdf(file,say);
  const cv=await imageToCanvas(file);const r=await wordsFromOcr(cv,say);r.source='ocr';return r;
}

/* ---------- understanding what was read ---------- */
function groupRows(words){
  if(!words.length)return[];
  const hs=words.map(w=>w.y1-w.y0).sort((a,b)=>a-b),mh=hs[Math.floor(hs.length/2)]||10,rows=[];
  [...words].sort((a,b)=>(a.y0+a.y1)-(b.y0+b.y1)).forEach(w=>{
    const cy=(w.y0+w.y1)/2,r=rows.find(r=>Math.abs(r.cy-cy)<mh*.55);
    if(r){r.words.push(w);r.cy=(r.cy*(r.words.length-1)+cy)/r.words.length;}else rows.push({cy,words:[w]});
  });
  rows.forEach(r=>{r.words.sort((a,b)=>a.x0-b.x0);r.text=r.words.map(w=>w.t).join(' ');});
  return rows.sort((a,b)=>a.cy-b.cy);
}
const cellText=ws=>ws.sort((a,b)=>a.x0-b.x0).map(w=>w.t).join(' ').replace(/[|\[\]_]+/g,' ').replace(/(^|\s)[lI](?=[A-Z][a-z])/g,'$1').replace(/\s+/g,' ').trim();
const toIsoDate=s=>{
  const m=String(s).match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);if(m){let y=+m[3];if(y<100)y+=2000;const mo=+m[2],d=+m[1];if(mo>=1&&mo<=12&&d>=1&&d<=31)return y+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
  const M=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],n=String(s).match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*,?\s*(\d{4})/i);
  if(n)return n[3]+'-'+String(M.indexOf(n[2].toLowerCase())+1).padStart(2,'0')+'-'+String(+n[1]).padStart(2,'0');
  return'';
};
const flueFrom=s=>{s=String(s||'');if(/\b(rs|room ?sealed|balanced|fan(ned)?)\b/i.test(s))return'RS';if(/\b(of|open ?flue)\b/i.test(s))return'OF';if(/\b(fl|flueless)\b/i.test(s))return'FL';return'';};

function findBlock(rows,names,stopNames){
  /* the area under a heading such as PROPERTY, as the words inside it (works for side-by-side columns) */
  const re=new RegExp('^('+names.join('|')+')','i');let head=null;
  for(const r of rows){const w=r.words.find(w=>re.test(w.t.replace(/[^A-Za-z]/g,'')));if(w){head={w,row:r};break;}}
  if(!head)return null;
  const x0=head.w.x0-6;let x1=Infinity;
  const pw=Math.max(...rows.map(r=>r.words[r.words.length-1].x1)),gap=pw*.06;
  const others=head.row.words.filter(w=>w.x0>head.w.x1+gap&&/^(landlord|agent|customer|client|engineer|property|installation|premises|tenant|company|registered)/i.test(w.t.replace(/[^A-Za-z]/g,'')));
  if(others.length)x1=others[0].x0-6;
  const stop=new RegExp('^('+(stopNames||['appliance','faults','installation','notes','signature']).join('|')+')','i');
  const out=[];
  for(const r of rows){
    if(r.cy<=head.row.cy+2)continue;
    if(r.words.some(w=>stop.test(w.t.replace(/[^A-Za-z]/g,''))&&w.x0<x1&&r!==head.row)&&r.words.length<8)break;
    const ws=r.words.filter(w=>w.x0>=x0&&w.x0<x1);if(ws.length)out.push({cy:r.cy,words:ws});
  }
  return out;
}
function parseBlock(lines){
  const rec={name:'',company:'',address:'',postcode:'',phone:'',email:''};if(!lines)return rec;
  let cur=null;const addr=[];
  lines.forEach(l=>{
    const first=l.words[0].t.replace(/[^A-Za-z]/g,'').toLowerCase(),rest=cellText(l.words.slice(1));
    if(first==='name'){rec.name=rest;cur='name';}
    else if(first==='company'||first==='business'){rec.company=rest;cur='company';}
    else if(first==='address'){if(rest)addr.push(rest);cur='address';}
    else if(first==='postcode'||first==='post'){rec.postcode=(rest.replace(/^code\s*/i,'')||'').toUpperCase();cur='post';}
    else if(first==='telephone'||first==='tel'||first==='phone'||first==='mobile'){rec.phone=rest;cur='tel';}
    else if(first==='email'){rec.email=rest.replace(/\s+/g,'');cur='email';}
    else if(cur==='address'){const t=cellText(l.words);if(t&&!/^[-—_\s]+$/.test(t))addr.push(t);}
  });
  rec.address=addr.join('\n');
  const m=rec.postcode.match(POSTCODE_RE);if(m)rec.postcode=(m[1]+' '+m[2]).toUpperCase();
  return rec;
}
function parseAppliances(rows){
  /* find the table by its header words, then read each row cell by cell */
  const hi=rows.findIndex((r,i)=>{const t=r.text.toLowerCase();return/\btype\b/.test(t)&&/\bmake\b/.test(t)&&i>0;});
  if(hi<0)return parseAppliancesLoose(rows);
  const hdr=rows[hi],find=re=>hdr.words.find(w=>re.test(w.t.replace(/[^A-Za-z]/g,'')));
  const col={loc:find(/^(room|location|position)/i),type:find(/^(type|appliance)$/i),make:find(/^(make|manufacturer)/i),model:find(/^model/i),flue:find(/^flue/i)};
  const order=Object.entries(col).filter(([,w])=>w).sort((a,b)=>(a[1].x0+a[1].x1)-(b[1].x0+b[1].x1));
  if(order.length<3)return parseAppliancesLoose(rows);
  const left=col.loc?col.loc.x0-8:order[0][1].x0-8;
  const cuts=order.map(([k,w],i)=>{const nextW=order[i+1]&&order[i+1][1];const c=w;return{k,from:(i===0?left:(order[i-1][1].x1+w.x0)/2),to:nextW?(w.x1+nextW.x0)/2:w.x1+Math.max(60,(w.x1-w.x0)*2)};});
  /* a second header line (for example "Flue / type") sits just under the first: skip it */
  let start=hi+1;if(rows[start]&&rows[start].words.every(w=>/^[a-z'\-\/]{1,10}$/i.test(w.t))&&rows[start].words.length<20&&/(type|ed|ratio|mbar|lord|kw|ppm|devices|lation|sound|test|iced|use)/i.test(rows[start].text))start++;
  const out=[],end=/^(faults|notes|installation|safety defects|signature|comments|remedial|defects)/i;
  for(let i=start;i<rows.length;i++){
    const r=rows[i];if(end.test(r.text.replace(/^[\d\s.|]+/,'')))break;
    const cell={};cuts.forEach(c=>cell[c.k]=cellText(r.words.filter(w=>{const m=(w.x0+w.x1)/2;return m>=c.from&&m<c.to;})));
    const filled=['loc','type','make','model'].filter(k=>cell[k]&&cell[k].replace(/[^A-Za-z0-9]/g,'').length>=2).length;
    const known=MAKES.some(m=>(cell.make||'').toLowerCase().includes(m.toLowerCase()));
    if(filled<2&&!known)continue;
    out.push({location:cap(cell.loc),type:normType(cell.type),make:cap(cell.make),model:(cell.model||'').trim(),flue_type:flueFrom(cell.flue)});
  }
  return out.slice(0,8);
}
const cap=s=>(s||'').trim().replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g,'').replace(/\b([a-z])/g,(m,c,i,all)=>i===0?c.toUpperCase():m);
function normType(s){s=String(s||'').trim();const l=s.toLowerCase();for(const k of Object.keys(TYPE_WORDS))if(l.includes(k))return TYPE_WORDS[k];return cap(s);}
function parseAppliancesLoose(rows){
  /* no table header found: look for lines that mention a known make or an appliance type */
  const out=[];
  rows.forEach(r=>{
    const t=r.text.replace(/[|\[\]_]+/g,' ').replace(/\s+/g,' ');const l=t.toLowerCase();
    const make=MAKES.find(m=>l.includes(m.toLowerCase()));const type=Object.keys(TYPE_WORDS).find(k=>new RegExp('\\b'+k+'\\b').test(l));
    const loc=LOCATION_WORDS.find(w=>new RegExp('\\b'+w+'\\b').test(l));
    if(!(make&&(type||loc)))return;
    let model='';if(make){const after=t.slice(l.indexOf(make.toLowerCase())+make.length).trim().split(' ');const stop=/^(yes|no|pass|fail|n\/a|na|ok|rs|of|fl|cf|bf|\d{1,2})$/i;const m=[];for(const a of after){if(stop.test(a)||m.length>=3)break;m.push(a);}model=m.join(' ');}
    out.push({location:cap(loc||''),type:type?TYPE_WORDS[type]:'',make:cap(make),model,flue_type:flueFrom(t)});
  });
  return out.slice(0,8);
}
function parseScan(read){
  const rows=groupRows(read.words),all=rows.map(r=>r.text).join('\n');
  const prop=parseBlock(findBlock(rows,['property','installation','premises','site','jobaddress','inspected']));
  const land=parseBlock(findBlock(rows,['landlord','agent','customer','client','tenant']));
  const cust=land.name?land:prop,jobDiff=land.name&&prop.address&&prop.address.replace(/\s/g,'')!==land.address.replace(/\s/g,'');
  /* fall back to anything that looks like a postcode, phone or email when the headings were not found */
  if(!cust.postcode){const pcs=[...all.matchAll(new RegExp(POSTCODE_RE.source,'gi'))].map(m=>(m[1]+' '+m[2]).toUpperCase());if(pcs.length)cust.postcode=pcs.length>1?pcs[1]:pcs[0];}
  if(!cust.phone){const m=all.match(/\b(0\d{3,4}\s?\d{3}\s?\d{3,4}|07\d{3}\s?\d{6})\b/);if(m)cust.phone=m[1];}
  if(!cust.email){const m=all.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);if(m)cust.email=m[0];}
  const noRe=/(record|certificate|cert|serial|report|number|no)\.?\s*(no\.?|number|#)?\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/]{4,})/gi;
  let certNo='';for(const m of all.matchAll(noRe)){if(/\d/.test(m[3])&&m[3].length>=5){certNo=m[3];break;}}
  if(!certNo){const m=all.match(/\b[A-Z]{2,}\d*(?:-[A-Z0-9]+){2,}\b/);if(m)certNo=m[0];}
  let date='';for(const m of all.matchAll(/(checked on|date of|inspection date|issued|date)[^\d\n]{0,12}([\d\/.\-]+\s?[A-Za-z]*\s?\d{0,4})/gi)){const d=toIsoDate(m[2]);if(d){date=d;break;}}
  if(!date){const m=all.match(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/);if(m)date=toIsoDate(m[0]);}
  const head=rows.slice(0,6).map(r=>r.text).join(' '),hint=FORM_HINTS.find(([re])=>re.test(head));
  const clear=read.words.filter(w=>w.t.replace(/[^A-Za-z0-9]/g,'').length>=3).map(w=>w.c).sort((a,b)=>a-b);
  const conf=clear.length?clear[Math.floor(clear.length/2)]:0;
  return{customer:{name:cust.name,company:cust.company,address:cust.address,postcode:cust.postcode,phone:cust.phone,email:cust.email},
    job:jobDiff?{name:prop.name,address:prop.address,postcode:prop.postcode,phone:prop.phone}:null,
    appliances:parseAppliances(rows),certNo,date,form:hint?hint[1]:'Gas-Safety-Record-Template.pdf',conf,words:clear.length,source:read.source};
}
/* only printed or typed certificates are accepted */
function unreadable(s){return s.source==='ocr'&&(s.words<25||s.conf<62);}

/* ---------- matching a customer ---------- */
function matchCustomers(c){
  const pc=normPost(c.postcode),nm=normName(c.name),house=((c.address||'').match(/\b\d+[A-Za-z]?\b/)||[''])[0].toLowerCase();
  return customers.map(x=>{
    let score=0;const xp=normPost(x.postcode),xn=normName(x.name),xh=((x.address||'').match(/\b\d+[A-Za-z]?\b/)||[''])[0].toLowerCase();
    if(pc&&xp===pc){score+=3;if(house&&xh===house)score+=3;}
    if(nm&&xn===nm)score+=4;else if(nm&&xn&&(xn.includes(nm)||nm.includes(xn)||surname(x.name)===surname(c.name)&&surname(c.name)))score+=1;
    return{x,score};
  }).filter(m=>m.score>=4).sort((a,b)=>b.score-a.score).map(m=>m.x);
}

/* ---------- the screens ---------- */
function scanFlow(){
  sheet('Scan last year’s certificate',(sh,close)=>{
    const body=el('div',{class:'stack'});sh.append(body);
    const mobile=isMobile()||(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
    const cam=el('input',{type:'file',accept:'image/*',capture:'environment',hidden:''}),pick=el('input',{type:'file',accept:'image/*,application/pdf,.pdf',hidden:''});
    const say=t=>{body.replaceChildren(el('p',{text:t}),el('p',{class:'muted',text:'Nothing is sent anywhere. It is read on this device.'}));};
    const start=async f=>{
      if(!f)return;
      try{
        const read=await readDocument(f,say);const parsed=parseScan(read);
        if(unreadable(parsed)){refuse(f,parsed);return;}
        check(f,parsed);
      }catch(e){console.error(e);body.replaceChildren(el('p',{text:'Could not read that file: '+e.message}),el('div',{class:'bar'},btn('Try again','primary',intro),btn('Cancel','',close)));}
    };
    cam.onchange=e=>{start(e.target.files[0]);e.target.value='';};pick.onchange=e=>{start(e.target.files[0]);e.target.value='';};
    const intro=()=>{
      body.replaceChildren(el('p',{text:'Take a photo of last year’s certificate, or choose a PDF or picture of it. GazSafe reads the customer and appliances so you do not have to type them again.'}),
        el('ul',{class:'pts'},el('li',{text:'Printed or typed certificates only. Handwritten ones cannot be read safely.'}),el('li',{text:'Readings, results, dates and signatures are never copied.'}),el('li',{text:'You check everything before anything is saved.'})),
        el('div',{class:'bar'},mobile?btn('Take a photo','primary',()=>cam.click(),'plus'):null,btn(mobile?'Choose a picture or PDF':'Choose a PDF or picture file','primary',()=>pick.click(),'file'),btn('Cancel','',close)),cam,pick);
    };
    const refuse=(f,s)=>{
      body.replaceChildren(el('p',{text:'This looks handwritten or too unclear to read safely, so I have not used it.'}),
        el('p',{class:'muted',text:'Handwritten certificates leave too much room for mistakes. Retake the photo flat, in good light, or type the details in instead.'}),
        el('div',{class:'bar'},btn('Try another picture','primary',intro),btn('Type it in instead','',()=>{close();newCertificate({});}),btn('Cancel','',close)),cam,pick);
    };
    const check=(file,s)=>{
      const st={cust:{...s.customer},job:s.job?{...s.job}:null,apps:s.appliances.map(a=>({on:true,...a})),certNo:s.certNo,date:s.date,form:s.form,useId:null};
      const cands=matchCustomers(st.cust);st.useId=cands.length?cands[0].id:null;
      const draw=()=>{
        body.replaceChildren();
        body.append(el('p',{text:'This is what was found. Check it, fix anything that is wrong, untick anything you do not want.'}));
        const inp=(label,get,set,type)=>{const i=el('input',{type:type||'text','aria-label':label,value:get()||'',autocomplete:'off'});i.oninput=()=>set(i.value);return el('label',{class:'field'},el('span',{text:label}),i);};
        body.append(el('h4',{text:'Customer'}));
        if(cands.length)body.append(el('div',{class:'statenote done'},el('span',{text:st.useId?'This matches an existing customer: '+(customers.find(c=>c.id===st.useId)||{}).name+'.':'A new customer will be created.'}),
          btn(st.useId?'Make a new customer instead':'Use '+cands[0].name,'small',()=>{st.useId=st.useId?null:cands[0].id;draw();})));
        else body.append(el('p',{class:'muted',text:'No existing customer matches, so a new one will be created.'}));
        [['Name','name'],['Company','company'],['Phone','phone'],['Email','email'],['Postcode','postcode']].forEach(([l,k])=>body.append(inp(l,()=>st.cust[k],v=>st.cust[k]=v)));
        const ad=el('textarea',{'aria-label':'Address',rows:'3'});ad.value=st.cust.address||'';ad.oninput=()=>st.cust.address=ad.value;body.append(el('label',{class:'field'},el('span',{text:'Address'}),ad));
        body.append(el('h4',{text:'Appliances ('+st.apps.filter(a=>a.on).length+')'}));
        if(!st.apps.length)body.append(el('p',{class:'muted',text:'No appliances were found. You can add them below, or fill them in on the new certificate.'}));
        st.apps.forEach((a,i)=>{
          const cb=el('input',{type:'checkbox','aria-label':'Use appliance '+(i+1)});cb.checked=a.on;cb.onchange=()=>{a.on=cb.checked;draw();};
          body.append(el('div',{class:'card pad'},el('label',{class:'check'},cb,' Appliance '+(i+1)),
            (()=>{const bad=[];if(a.type&&!Object.keys(TYPE_WORDS).some(k=>a.type.toLowerCase().includes(k)))bad.push('type');if(a.make&&!MAKES.some(m=>a.make.toLowerCase().includes(m.toLowerCase())))bad.push('make');if(!a.location)bad.push('location');return bad.length?el('p',{class:'statenote',text:'Please check the '+bad.join(', ')+' against the certificate.'}):null;})(),
            ...[['Location','location'],['Type','type'],['Make','make'],['Model','model'],['Flue (RS, OF, FL)','flue_type']].map(([l,k])=>inp(l,()=>a[k],v=>a[k]=v))));
        });
        body.append(el('div',{class:'bar'},btn('Add an appliance','',()=>{st.apps.push({on:true,location:'',type:'',make:'',model:'',flue_type:''});draw();},'plus')));
        body.append(el('h4',{text:'The old certificate'}),inp('Certificate number',()=>st.certNo,v=>st.certNo=v),inp('Date on the certificate',()=>st.date,v=>st.date=v,'date'));
        const sel=el('select',{'aria-label':'Form'},...forms.filter(f=>!f.rev||true).map(f=>el('option',{value:f.file,text:f.name,...(f.file===st.form?{selected:''}:{})})));sel.onchange=()=>st.form=sel.value;
        body.append(el('label',{class:'field'},el('span',{text:'Type of form'}),sel));
        if(!st.certNo)body.append(el('p',{class:'muted',text:'No certificate number was found. Type it in above, or leave it blank.'}));
        body.append(el('p',{class:'muted',text:'The scan is saved on the customer as “form - customer - certificate number”. Readings, results and signatures are not copied.'}),
          el('div',{class:'bar'},btn('Save and start a new certificate','primary',()=>save(true),'check'),btn('Save only','',()=>save(false)),btn('Cancel','',close)));
      };
      const save=async openNew=>{
        if(!st.cust.name.trim()){toast('Type the customer’s name first',true);return;}
        try{const id=await saveScan(file,st,openNew);close();if(openNew&&id)go('cert/'+id);else{toast('Scan saved on the customer');render();}}catch(e){console.error(e);toast('Could not save: '+e.message,true);}
      };
      draw();
    };
    intro();
  },true);
}

async function saveScan(file,st,openNew){
  let c=st.useId?customers.find(x=>x.id===st.useId):null;
  if(c){ /* fill only what is blank, never overwrite */
    const upd={...c};let ch=false;['company','address','postcode','phone','email'].forEach(k=>{if(blank(upd[k])&&!blank(st.cust[k])){upd[k]=st.cust[k];ch=true;}});
    if(st.job){['job_name','job_address','job_postcode','job_phone'].forEach(k=>{const v=st.job[k.replace('job_','')];if(blank(upd[k])&&!blank(v)){upd[k]=v;ch=true;}});}
    if(ch){await put('customers',upd);c=upd;}
  }else{
    const rec={...blankCust(),...st.cust};if(st.job){rec.job_name=st.job.name;rec.job_address=st.job.address;rec.job_postcode=st.job.postcode;rec.job_phone=st.job.phone;}
    rec.id=await put('customers',rec);c=rec;
  }
  if(st.date)c.last_issue=c.last_issue||st.date;
  await loadAll();
  /* keep the picture or PDF on the customer: form - customer - certificate number */
  const f=forms.find(x=>x.file===st.form),title=safeName((f?f.name:'Certificate')+' - '+c.name+' - '+(st.certNo||'no number'),'Previous record');
  let blob=file,mime=file.type||'application/octet-stream';
  if(/^image\//.test(mime)){const s=await shrinkImage(file);blob=s.blob;mime='image/jpeg';}
  await put('photos',{kind:'scan',ref:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()),cust:c.id,custName:c.name,property:'',certRef:'',certNo:st.certNo||'',form:f?f.name:'',
    title,certDate:st.date||'',label:'Previous record',note:'',taken:new Date().toISOString(),lat:null,lon:null,size:blob.size,mime,blob});
  await loadPhotos();
  if(!openNew)return null;
  const eng=(users.find(u=>u.is_default)||users[0]||{}).id,id=await createCert({form:st.form,cust:c.id,eng,date:today()});
  await loadAll();const k=certs.find(x=>x.id===id);
  if(k){
    st.apps.filter(a=>a.on).forEach((a,n)=>{const p='a'+(n+1)+'.';k.vals[p+'location']=a.location||'';k.vals[p+'type']=a.type||'';k.vals[p+'make']=a.make||'';k.vals[p+'model']=a.model||'';if(a.flue_type)k.vals[p+'flue_type']=a.flue_type;});
    await putCert(k);
  }
  return id;
}

/* the customer's previous records */
function customerScansSection(c){
  const mine=photoCache.filter(p=>p.kind==='scan'&&p.cust===c.id).sort((a,b)=>(b.certDate||'').localeCompare(a.certDate||''));
  const sec=el('div',{class:'stack'},el('h3',{text:'Previous records'+(mine.length?' ('+mine.length+')':'')}));
  if(!mine.length){sec.append(el('p',{class:'muted',text:'Scanned paper certificates appear here.'}));}
  mine.forEach(p=>sec.append(el('div',{class:'card pad'},el('b',{text:p.title}),el('p',{class:'muted',text:(p.certDate?'Certificate dated '+fmtD(p.certDate):'No date read')+' · '+fmtKB(p.size)}),
    el('div',{class:'bar'},btn('Open','',()=>{const u=URL.createObjectURL(p.blob);const a=el('a',{href:u,target:'_blank',rel:'noopener'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);},'file'),
      btn('Delete','danger',async()=>{if(!await confirmX('Delete this scan? This cannot be undone.','Delete',true))return;await del('photos',p.id);await loadPhotos();render();},'trash')))));
  sec.append(el('div',{class:'bar'},btn('Scan a paper certificate','',scanFlow,'file')));
  return sec;
}
