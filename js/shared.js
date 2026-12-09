"use strict";
/* Filling the PDFs and reading imported files. */
function fmtPostcode(p){p=(p||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(p))return p.slice(0,-3)+' '+p.slice(-3);return(p||'').trim();}
const PC=/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
function u8ToB64(u){let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);}
function b64ToU8(b){const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
/* logo / name placement - shared by the preview and the PDF stamper.
   Empty space at the top left of every form, in points (A4). Nothing is drawn there until you add a logo or company name. */
function zoneFor(w,h){const k=Math.max(w,h)/841.89;return{x:18*k,top:11*k,w:130*k,h:40*k};}
function sanitise(s){return(s||'').replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,'-').replace(/\u2026/g,'...').replace(/[^\x20-\x7E -ÿ]/g,'').trim();}
function fit(ar,bw,bh){let w=bw,h=bw/ar;if(h>bh){h=bh;w=bh*ar;}return{w,h};}
function wrap(text,width,size,mw){const words=text.split(/\s+/),lines=[];let cur='';for(const wd of words){const t=cur?cur+' '+wd:wd;if(mw(t,size)<=width||!cur)cur=t;else{lines.push(cur);cur=wd;}}if(cur)lines.push(cur);return lines;}
function layoutZone(zw,zh,ar,name,mw){
  const ops=[];
  if(ar&&name){const lh=zh*0.68,f=fit(ar,zw,lh);ops.push({t:'img',x:(zw-f.w)/2,y:(lh-f.h)/2,w:f.w,h:f.h});let s=8.5;while(s>5&&mw(name,s)>zw)s-=.5;ops.push({t:'txt',text:name,cx:zw/2,base:zh-3,size:s});}
  else if(ar){const f=fit(ar,zw,zh);ops.push({t:'img',x:(zw-f.w)/2,y:(zh-f.h)/2,w:f.w,h:f.h});}
  else if(name){for(let s=12;s>=5;s-=.5){const L=wrap(name,zw,s,mw);if(L.length<=3&&L.every(l=>mw(l,s)<=zw)&&L.length*s*1.15<=zh){const top=(zh-L.length*s*1.15)/2;L.forEach((l,i)=>ops.push({t:'txt',text:l,cx:zw/2,base:top+s*(i+1)*1.15-s*0.2,size:s}));break;}}}
  return ops;
}
async function stampPdf(bytes,c){
  await loadScript('lib/pdf-lib.min.js');const{PDFDocument,StandardFonts,rgb}=PDFLib;
  const pdf=await PDFDocument.load(bytes,{ignoreEncryption:true});const font=await pdf.embedFont(StandardFonts.HelveticaBold);
  let img=null,ar=0;
  if(c.show_logo&&c.logo&&c.logo.length){img=c.logo_mime==='image/png'?await pdf.embedPng(c.logo):await pdf.embedJpg(c.logo);ar=img.width/img.height;}
  const name=c.show_name?sanitise(c.company_name):'';if(!img&&!name)throw new Error('nothing to add');
  const mw=(t,s)=>font.widthOfTextAtSize(t,s);
  for(const page of pdf.getPages()){
    const{width,height}=page.getSize();const z=zoneFor(width,height);
    layoutZone(z.w,z.h,ar,name,mw).forEach(o=>{
      if(o.t==='img')page.drawImage(img,{x:z.x+o.x,y:height-z.top-o.y-o.h,width:o.w,height:o.h});
      else page.drawText(o.text,{x:z.x+o.cx-mw(o.text,o.size)/2,y:height-z.top-o.base,size:o.size,font,color:rgb(0,0,0)});});
  }
  return await pdf.save();
}

function autofill(meta,c,eng,co,dateIso,certNo){
  const a=meta.auto,v={};const setv=(n,x)=>{if(n&&x!=null&&String(x).trim()!=='')v[n]=String(x).trim();};
  const lines=t=>(t||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const fillLines=(names,arr)=>{if(!names||!names.length)return;arr=arr.slice();if(arr.length>names.length){const tail=arr.splice(names.length-1).join(', ');arr.push(tail);}names.forEach((n,i)=>setv(n,arr[i]));};
  setv(a.cert,certNo);setv(a.date,fmtD(dateIso));(a.cert2||[]).forEach(n=>setv(n,certNo));
  const cb=a.co||{};
  setv(cb.eng,eng&&eng.full_name);setv(cb.name,co.company_name);fillLines(cb.a,lines(co.address));setv(cb.pc,co.postcode);setv(cb.tel,co.phone||(eng&&eng.phone));setv(cb.gs,co.gas_safe_reg_no);setv(cb.id,eng&&eng.gas_safe_id_card_no);
  setv(a.print_eng,eng&&eng.full_name);
  if(c){const k=a.cus||{};setv(k.name,c.name);setv(k.co,c.company);fillLines(k.a,lines(c.address));setv(k.pc,c.postcode);setv(k.tel,c.phone);setv(k.ll,c.landlord_agent);
    if(a.job){const j=a.job,hasJob=!!(c.job_address||c.job_postcode);setv(j.name,hasJob?(c.job_name||c.name):c.name);fillLines(j.a,lines(hasJob?c.job_address:c.address));setv(j.pc,hasJob?c.job_postcode:c.postcode);setv(j.tel,hasJob?(c.job_phone||c.phone):c.phone);}}
  return v;
}
function custFromForm(meta,vals){
  const a=meta.auto,k=a.cus||{},g=n=>(n&&vals[n]?String(vals[n]).trim():'');
  const join=names=>(names||[]).map(g).filter(Boolean).join('\n');
  const d={name:g(k.name),company:g(k.co),address:join(k.a),postcode:fmtPostcode(g(k.pc)),phone:g(k.tel),landlord_agent:g(k.ll),job_name:'',job_address:'',job_postcode:'',job_phone:''};
  if(a.job){const j=a.job,ja=join(j.a);if(ja&&ja!==d.address){d.job_name=g(j.name);d.job_address=ja;d.job_postcode=fmtPostcode(g(j.pc));d.job_phone=g(j.tel);}}
  return d;
}
/* ---------- PDF output ---------- */
/* Box shading that shows on screen and in the saved PDF but stays off the paper: it is added as a
   watermark annotation whose "Print" flag is not set. The boxes you type in are left white. */
async function shadeBlank(bytes,file){
  try{const meta=(await getMeta())[file];if(!meta)return bytes;await loadScript('lib/pdf-lib.min.js');
    const pdf=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});addShade(pdf,meta);return await pdf.save();
  }catch(e){console.warn('shading',e);return bytes;}
}
function addShade(pdf,meta){
  if(!meta||!meta.shade)return;
  const{PDFName}=PDFLib,ctx=pdf.context,n=v=>+v.toFixed(2),tones=['0.93 0.965 0.95 rg','0.85 0.925 0.905 rg'];
  pdf.getPages().forEach((page,p)=>{
    const rects=meta.shade[p];if(!rects||!rects.length)return;
    const{width:W,height:H}=page.getSize(),box=[0,0,W,H],re=r=>`${n(r[0])} ${n(H-r[1]-r[3])} ${n(r[2])} ${n(r[3])} re f`;
    const holes=meta.fields.filter(f=>(f.p||0)===p).map(f=>f.r);
    const inner=ctx.register(ctx.stream(rects.map(r=>tones[r[4]]+' '+re(r)).join('\n')+'\n1 1 1 rg\n'+holes.map(re).join('\n'),
      {Type:'XObject',Subtype:'Form',BBox:box,Group:{S:'Transparency',I:true},Resources:{}}));
    const outer=ctx.register(ctx.stream('/Mult gs /Tint Do',{Type:'XObject',Subtype:'Form',BBox:box,
      Resources:{ExtGState:{Mult:{Type:'ExtGState',BM:'Multiply'}},XObject:{Tint:inner}}}));
    const annot=ctx.register(ctx.obj({Type:'Annot',Subtype:'Watermark',Rect:box,F:192 /* read only, locked, and no Print flag: screen only */,AP:{N:outer}}));
    let list=page.node.Annots();if(!list){list=ctx.obj([]);page.node.set(PDFName.of('Annots'),list);}
    list.insert(0,annot);
  });
}
/* the words stamped across a page that is not a current certificate */
function stampText(cert){return !isIssued(cert)?'DRAFT - NOT A CERTIFICATE':cert.status==='void'?'VOID':cert.status==='amended'?'REPLACED':'';}
async function stampState(pdf,cert){
  const{StandardFonts,rgb,degrees}=PDFLib,bold=await pdf.embedFont(StandardFonts.HelveticaBold),plain=await pdf.embedFont(StandardFonts.Helvetica);
  const big=stampText(cert);
  const notes=[cert.status==='void'?'VOID: this certificate '+cert.cert_no+' has been cancelled.':'',cert.replaced_by?'Replaced by certificate '+cert.replaced_by+'.':'',cert.amends?'This certificate replaces '+cert.amends+'.':''].filter(Boolean).join(' ');
  for(const page of pdf.getPages()){
    const{width:W,height:H}=page.getSize();
    if(big){const a=Math.atan2(H,W);let s=90;while(s>12&&bold.widthOfTextAtSize(big,s)>Math.hypot(W,H)*.72)s-=2;
      const w=bold.widthOfTextAtSize(big,s),h=s*.35;
      page.drawText(big,{x:W/2-Math.cos(a)*w/2+Math.sin(a)*h,y:H/2-Math.sin(a)*w/2-Math.cos(a)*h,size:s,font:bold,color:rgb(.75,.1,.1),opacity:.22,rotate:degrees(a*180/Math.PI)});}
    if(notes)page.drawText(sanitise(notes),{x:18,y:5,size:7,font:plain,color:rgb(0,0,0)});
  }
}
async function buildCertPdf(cert,withLogo){
  await loadScript('lib/pdf-lib.min.js');const{PDFDocument,StandardFonts,PDFTextField,PDFCheckBox,rgb}=PDFLib;
  const f=forms.find(x=>x.file===cert.form_file);if(!f)throw new Error('the blank form is missing - restore it on the Forms tab');
  const pdf=await PDFDocument.load(f.bytes,{ignoreEncryption:true});const form=pdf.getForm();const font=await pdf.embedFont(StandardFonts.Helvetica);
  const grid=await getMeta(),wide=((grid[cert.form_file]||{}).fields||[]).filter(x=>x.cover);
  for(const w of wide){
    const pg=pdf.getPage(w.p),H=pg.getHeight(),[cx,cy,cw,ch]=w.cover,[x,y,bw,bh]=w.r;
    pg.drawRectangle({x:cx,y:H-cy-ch,width:cw,height:ch,color:rgb(1,1,1)});
    pg.drawText('Record no.',{x:w.label.x,y:H-y-bh+2,size:w.label.size,font,color:rgb(.4,.4,.4)});
    pg.drawLine({start:{x,y:H-y-bh},end:{x:x+bw,y:H-y-bh},thickness:.5,color:rgb(.55,.55,.55)});
    try{const t=String((cert.vals||{})[w.n]||''),fld=form.getTextField(w.n);fld.acroField.getWidgets().forEach(wd=>wd.setRectangle({x,y:H-y-bh,width:bw,height:bh}));
      let s=9;while(s>5&&font.widthOfTextAtSize(t,s)>bw-4)s-=.25;const da='0 g /Helv '+s+' Tf';fld.acroField.setDefaultAppearance(da);fld.acroField.getWidgets().forEach(wd=>wd.setDefaultAppearance(da));}catch(e){console.warn('number box',e);}
  }
  for(const[n,val]of Object.entries(cert.vals||{})){
    if(isInk(val))continue;
    let fld;try{fld=form.getField(n);}catch(e){continue;}
    if(fld instanceof PDFTextField){let t=String(val).split('\n').map(sanitise).filter(Boolean).join(fld.isMultiline()?'\n':', ');const ml=fld.getMaxLength();if(ml)t=t.slice(0,ml);if(t){fld.setText(t);capSize(fld,t,font);fld.updateAppearances(font);}}
    else if(fld instanceof PDFCheckBox){if(val){tickAppearance(pdf,fld);fld.check();}else fld.uncheck();}
  }
  try{const meta=(await getMeta())[cert.form_file];const ital=await pdf.embedFont(StandardFonts.TimesRomanItalic);
    for(const f of(meta?meta.fields:[]))if(cert.vals&&isInk(cert.vals[f.n])){
      const pg=pdf.getPage(f.p),d=inkFit(cert.vals[f.n],f.r[2],f.r[3]);
      if(d)pg.drawSvgPath(d,{x:f.r[0],y:pg.getHeight()-f.r[1],borderColor:rgb(0,0,0.35),borderWidth:1.1,borderLineCap:PDFLib.LineCapStyle.Round});
    }else if(f.x&&cert.vals&&cert.vals[f.n]){
      const pg=pdf.getPage(f.p),H=pg.getHeight(),t=String(cert.vals[f.n]).split('\n').map(sanitise).filter(Boolean).join(' ');if(!t)continue;
      let sz=Math.min(18,f.r[3]*0.7);const fs=f.n.startsWith('sig')?ital:font;while(sz>6&&fs.widthOfTextAtSize(t,sz)>f.r[2]-4)sz-=0.5;
      pg.drawText(t,{x:f.r[0]+3,y:H-f.r[1]-f.r[3]/2-sz*0.3,size:sz,font:fs,color:rgb(0,0,0.35)});}
  }catch(e){console.warn('extra fields',e);}
  const c=issuingCompany(cert),showL=c.logo&&c.logo.length,name=sanitise(c.company_name||'');
  if(showL||name){
    const bold=await pdf.embedFont(StandardFonts.HelveticaBold);let img=null,ar=0;
    if(showL){img=c.logo_mime==='image/png'?await pdf.embedPng(c.logo):await pdf.embedJpg(c.logo);ar=img.width/img.height;}
    const mw=(t,s)=>bold.widthOfTextAtSize(t,s);
    for(const page of pdf.getPages()){const{width,height}=page.getSize();const z=zoneFor(width,height);
      layoutZone(z.w,z.h,ar,name,mw).forEach(o=>{if(o.t==='img')page.drawImage(img,{x:z.x+o.x,y:height-z.top-o.y-o.h,width:o.w,height:o.h});else page.drawText(o.text,{x:z.x+o.cx-mw(o.text,o.size)/2,y:height-z.top-o.base,size:o.size,font:bold,color:rgb(0,0,0)});});}
  }
  try{addShade(pdf,(await getMeta())[cert.form_file]);}catch(e){console.warn('shading',e);}
  await stampState(pdf,cert);
  return await pdf.save();
}
/* the blank forms' own tick appearance can be missing a font glyph, so each ticked box gets a drawn tick of its own */
function tickAppearance(pdf,fld){
  try{
    const{PDFName,PDFDict}=PDFLib,ctx=pdf.context;const on=(fld.acroField.getOnValue&&fld.acroField.getOnValue())||PDFName.of('Yes');
    for(const w of fld.acroField.getWidgets()){
      const r=w.getRectangle(),W=r.width,H=r.height,lw=Math.max(1.1,Math.min(W,H)*0.16);
      const st=ctx.stream(`q 1 1 1 rg 0 0 ${W.toFixed(2)} ${H.toFixed(2)} re f 0 0 0 RG 1.2 w 0.6 0.6 ${(W-1.2).toFixed(2)} ${(H-1.2).toFixed(2)} re S ${lw.toFixed(2)} w 1 J 1 j ${(W*0.2).toFixed(2)} ${(H*0.5).toFixed(2)} m ${(W*0.42).toFixed(2)} ${(H*0.2).toFixed(2)} l ${(W*0.82).toFixed(2)} ${(H*0.82).toFixed(2)} l S Q`,{Type:'XObject',Subtype:'Form',FormType:1,BBox:[0,0,W,H]});
      const ref=ctx.register(st);
      let ap=w.dict.lookupMaybe(PDFName.of('AP'),PDFDict);if(!ap){ap=ctx.obj({});w.dict.set(PDFName.of('AP'),ap);}
      let N=ap.lookupMaybe(PDFName.of('N'),PDFDict);if(!N){N=ctx.obj({});ap.set(PDFName.of('N'),N);}
      N.set(on,ref);
    }
  }catch(e){console.warn('tick',e);}
}

/* a short note in a big box would otherwise print in huge letters: keep it at 10pt, smaller only if it must be */
function capSize(fld,t,font){
  try{const r=fld.acroField.getWidgets()[0].getRectangle();
    if(r.height>40&&!fld.isMultiline())fld.enableMultiline();
    if(!fld.isMultiline()||r.height<=20)return;
    const lines=s=>t.split('\n').reduce((n,p)=>{let line='';p.split(' ').forEach(w=>{const x=line?line+' '+w:w;if(line&&font.widthOfTextAtSize(x,s)>r.width-4){n++;line=w;}else line=x;});return n+1;},0);
    let s=10;while(s>5&&lines(s)*font.heightAtSize(s)*1.15>r.height-2)s-=0.5;
    fld.acroField.setDefaultAppearance('0 g /Helv '+s+' Tf');
    fld.acroField.getWidgets().forEach(w=>w.setDefaultAppearance('0 g /Helv '+s+' Tf'));}catch(e){console.warn('font size',e);}
}
