"use strict";
/* Photos: taken or added on the certificate, shrunk, kept on this device and linked to the customer, the property and the
   certificate. They stay out of the certificate PDF. They do not sync by themselves: they move by backup, folder or import. */

const PHOTO_LABELS=['Appliance','Data plate','Flue','Meter','Fault','Other'];
const photoKey=cert=>cert.created||('id'+cert.id);
const photoCountFor=cert=>photoCache.filter(p=>p.certRef===photoKey(cert)).length;
let photoCache=[];                                   /* every photo on this device (small records, blobs inside) */
async function loadPhotos(){try{photoCache=(await getAll('photos')).sort((a,b)=>(a.taken||'').localeCompare(b.taken||''));}catch(e){photoCache=[];}return photoCache;}
const photoOn=(k,def)=>{const v=ls.get(k);return v==null||v===''?def:v==='1';};
const fmtKB=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';

/* shrink to roughly 300 KB */
async function shrinkImage(file){
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
  let best=null;
  for(const max of[1600,1400,1200,1000,800]){
    const sc=Math.min(1,max/Math.max(bmp.width,bmp.height)),w=Math.round(bmp.width*sc),h=Math.round(bmp.height*sc);
    const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(bmp,0,0,w,h);
    for(const q of[.74,.64,.54]){
      const b=await new Promise(r=>c.toBlob(r,'image/jpeg',q));best={blob:b,w,h};
      if(b.size<=320*1024){if(bmp.close)bmp.close();return best;}
    }
  }
  if(bmp.close)bmp.close();return best;
}
function getPosition(){
  return new Promise(res=>{
    if(!navigator.geolocation||!photoOn('photoLoc',true))return res(null);
    const t=setTimeout(()=>res(null),5000);
    navigator.geolocation.getCurrentPosition(p=>{clearTimeout(t);res({lat:p.coords.latitude,lon:p.coords.longitude});},()=>{clearTimeout(t);res(null);},{enableHighAccuracy:true,timeout:4500,maximumAge:60000});
  });
}

/* put the location back into a JPEG (EXIF GPS) when sending it */
function withGps(u8,lat,lon){
  const dms=v=>{v=Math.abs(v);const d=Math.floor(v),m=Math.floor((v-d)*60),s=Math.round(((v-d)*60-m)*60*10000);return[[d,1],[m,1],[s,10000]];};
  const buf=new ArrayBuffer(8+2+12+4+2+4*12+4+48),dv=new DataView(buf);let o=0;
  const w16=v=>{dv.setUint16(o,v,true);o+=2;},w32=v=>{dv.setUint32(o,v,true);o+=4;};
  dv.setUint8(o++,73);dv.setUint8(o++,73);w16(42);w32(8);               /* II, 42, offset of the first block */
  w16(1);w16(0x8825);w16(4);w32(1);w32(26);w32(0);                       /* block 0: pointer to the GPS block */
  w16(4);                                                                 /* GPS block, four entries, starting at 26 */
  w16(1);w16(2);w32(2);dv.setUint8(o,lat<0?83:78);o+=4;                   /* N or S */
  w16(2);w16(5);w32(3);w32(80);
  w16(3);w16(2);w32(2);dv.setUint8(o,lon<0?87:69);o+=4;                   /* E or W */
  w16(4);w16(5);w32(3);w32(104);w32(0);
  dms(lat).forEach(([n,d])=>{w32(n);w32(d);});dms(lon).forEach(([n,d])=>{w32(n);w32(d);});
  const tiff=new Uint8Array(buf,0,o),head=new Uint8Array([0xFF,0xE1,0,0,0x45,0x78,0x69,0x66,0,0]),len=2+6+tiff.length;
  head[2]=len>>8;head[3]=len&255;
  const out=new Uint8Array(2+head.length+tiff.length+(u8.length-2));
  out.set(u8.subarray(0,2),0);out.set(head,2);out.set(tiff,2+head.length);out.set(u8.subarray(2),2+head.length+tiff.length);
  return out;
}

const refsOf=cert=>Array.isArray(cert.photo_refs)?cert.photo_refs:[];
async function savePhotoRecord(cert,blob,w,h,label,note,pos){
  const c=customers.find(x=>x.id===cert.customer_id)||{};
  const rec={ref:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()),cust:cert.customer_id||null,custName:c.name||cert.customer_name||'',
    property:[(c.job_address||c.address||'').split('\n')[0],c.job_postcode||c.postcode||''].filter(Boolean).join(', '),
    certRef:photoKey(cert),certNo:cert.cert_no||'',form:cert.form_name||'',label:label||'Photo',note:note||'',taken:new Date().toISOString(),
    lat:pos?pos.lat:null,lon:pos?pos.lon:null,w,h,size:blob.size,blob};
  rec.id=await put('photos',rec);
  photoCache.push(rec);
  cert.photo_refs=[...refsOf(cert),{r:rec.ref,l:rec.label}];
  await putCert(cert);
  photoToFolder(rec);
  return rec;
}
function photoToFolder(rec){
  if(typeof folder==='undefined'||!folder.dir||!folder.ok)return;
  queue(async()=>{
    const d=await subDir('Photos',safeName(rec.custName,'Customer'));
    const stamp=rec.taken.slice(0,16).replace(/[:T]/g,'-');
    await writeFile(d,safeName(rec.label+' '+stamp+' '+(rec.certNo||''),'Photo')+'.jpg',rec.blob);
  });
}

/* ask what the photo is of */
function askLabel(preview){
  return new Promise(res=>{
    let done=false;
    const close=sheet('What is this a photo of?',(sh,close)=>{
      const note=el('input',{type:'text',placeholder:'Note (optional)','aria-label':'Note',autocomplete:'off'});
      const finish=l=>{if(done)return;done=true;close();res({label:l,note:note.value.trim()});};
      sh.append(el('img',{src:preview,alt:'',style:'max-width:100%;max-height:30vh;border-radius:10px;display:block;margin:0 auto 10px'}),
        el('div',{class:'chips'},...PHOTO_LABELS.map(l=>btn(l,'',()=>finish(l)))),note,
        el('div',{class:'bar'},btn('Save without a label','',()=>finish('Photo'))));
    });
    document.querySelectorAll('.overlay').forEach(o=>{o._closed=()=>{if(!done){done=true;res({label:'Photo',note:''});}};});
  });
}

async function addPhotos(cert,files,box){
  const list=[...files].filter(f=>/^image\//.test(f.type)||/\.(jpe?g|png|heic|webp)$/i.test(f.name));
  if(!list.length){toast('Choose a picture file',true);return;}
  let n=0;const pos=await getPosition();
  for(const f of list){
    try{
      const s=await shrinkImage(f);let label='Photo',note='';
      if(!photoOn('photoInstant',false)){const url=URL.createObjectURL(s.blob);const a=await askLabel(url);URL.revokeObjectURL(url);label=a.label;note=a.note;}
      await savePhotoRecord(cert,s.blob,s.w,s.h,label,note,pos);n++;
    }catch(e){console.error(e);toast('Could not read that picture: '+e.message,true);}
  }
  if(n)toast(n+(n===1?' photo':' photos')+' saved');
  if(box&&box.redraw)box.redraw();
}

function viewPhoto(p,after){
  const url=URL.createObjectURL(p.blob);
  sheet(p.label+(p.note?' · '+p.note:''),(sh,close)=>{
    sh.append(el('img',{src:url,alt:p.label+' photo',style:'max-width:100%;max-height:60vh;border-radius:10px;display:block;margin:0 auto 10px'}),
      el('p',{class:'muted',text:[p.custName,p.property,new Date(p.taken).toLocaleString('en-GB'),fmtKB(p.size)+(p.lat!=null?' · location saved':'')].filter(Boolean).join(' · ')}));
    sh.append(el('div',{class:'chips'},...PHOTO_LABELS.map(l=>btn(l,p.label===l?'primary':'',async()=>{p.label=l;await put('photos',p);close();viewPhoto(p,after);if(after)after();}))));
    sh.append(el('div',{class:'bar'},
      btn('Delete photo','danger',async()=>{if(!await confirmX('Delete this photo? This cannot be undone.','Delete',true))return;await del('photos',p.id);photoCache=photoCache.filter(x=>x.id!==p.id);close();if(after)after();toast('Photo deleted');},'trash'),
      btn('Close','',close)));
  });
  const o=document.querySelector('.overlay:last-of-type');if(o){const prev=o._closed;o._closed=()=>{URL.revokeObjectURL(url);if(prev)prev();};}
}

const thumbs=(list,after)=>{
  const g=el('div',{class:'thumbs',style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px'});
  list.forEach(p=>{
    const u=URL.createObjectURL(p.blob);
    const b=el('button',{type:'button',class:'btn',style:'padding:0;display:flex;flex-direction:column;overflow:hidden','aria-label':p.label+' photo, open'},
      el('img',{src:u,alt:'',style:'width:100%;aspect-ratio:1;object-fit:cover'}),el('span',{class:'muted',style:'padding:4px;font-size:13px',text:p.label}));
    b.querySelector('img').onload=()=>URL.revokeObjectURL(u);
    b.onclick=()=>viewPhoto(p,after);g.append(b);
  });
  return g;
};

/* the Photos card on a certificate */
function photoCard(cert){
  const box=el('section',{class:'card pad photos',style:'margin:12px 0'});
  const cam=el('input',{type:'file',accept:'image/*',capture:'environment',hidden:''});
  const pick=el('input',{type:'file',accept:'image/*',multiple:'',hidden:''});
  [cam,pick].forEach(i=>{i.onchange=e=>{addPhotos(cert,e.target.files,box);e.target.value='';};});
  const toggle=(key,def,text)=>{const cb=el('input',{type:'checkbox'});cb.checked=photoOn(key,def);cb.onchange=()=>ls.set(key,cb.checked?'1':'0');return el('label',{class:'check'},cb,' '+text);};
  box.redraw=()=>{
    const mine=photoCache.filter(p=>p.certRef===photoKey(cert)),missing=Math.max(0,refsOf(cert).length-mine.length);
    box.replaceChildren(el('h3',{text:'Photos'+(mine.length?' ('+mine.length+')':'')}),
      el('div',{class:'bar'},btn('Take photo','primary',()=>cam.click(),'plus'),btn('Add pictures','',()=>pick.click()),mine.length||true?btn('Email with photos','',()=>emailSheet(cert),'mail'):null),cam,pick);
    if(missing){
      box.append(el('div',{class:'statenote amended',role:'status'},el('span',{text:missing+(missing===1?' photo was':' photos were')+' taken on another device and '+(missing===1?'is':'are')+' not on this one. Photos do not copy across by themselves, which keeps your storage free. Get them onto this device (email them to yourself and save them, or drag them in from a folder), then press Add pictures.'})));
    }
    if(mine.length)box.append(thumbs(mine,box.redraw));
    box.append(el('div',{class:'stack'},toggle('photoLoc',true,'Save the location with each photo'),toggle('photoInstant',false,'Skip the label question (one tap, then it is saved)')),
      el('p',{class:'muted',text:'Photos stay on this device and are never put inside the certificate PDF.'}));
  };
  box.redraw();
  return box;
}

/* email (or share) the PDF with chosen photos */
function emailSheet(cert){
  sheet('Email certificate with photos',(sh,close)=>{
    const mine=photoCache.filter(p=>p.certRef===photoKey(cert)),picked=new Set();let pdf=null,noLoc=false;
    const info=el('p',{class:'muted'}),go_=btn('Share or email','primary',async()=>{
      go_.disabled=true;
      try{
        pdf=pdf||await pdfBytes(cert);
        const base=safeName((cert.form_name||'Certificate')+' - '+(cert.customer_name||'')+(cert.cert_no?' - '+cert.cert_no:''),'Certificate');
        const files=[new File([pdf],base+'.pdf',{type:'application/pdf'})];
        for(const p of mine.filter(p=>picked.has(p.id))){
          let u8=new Uint8Array(await p.blob.arrayBuffer());if(p.lat!=null&&!noLoc)u8=withGps(u8,p.lat,p.lon);
          files.push(new File([u8],safeName(base+' - '+p.label+' '+(files.length),'Photo')+'.jpg',{type:'image/jpeg'}));
        }
        if(navigator.canShare&&navigator.canShare({files})){await navigator.share({files,title:base});close();return;}
        files.forEach(f=>download(f,f.name));toast('Files saved to your Downloads. Now start a new email and attach them.');close();
      }catch(e){if(e.name!=='AbortError')toast('Could not share: '+e.message,true);}
      go_.disabled=false;
    },'mail');
    const total=()=>{const t=mine.filter(p=>picked.has(p.id)).reduce((a,p)=>a+p.size,0)+(pdf?pdf.length:150*1024);info.textContent='Certificate PDF'+(picked.size?' and '+picked.size+(picked.size===1?' photo':' photos'):'')+' · about '+fmtKB(t)+(t>20*1048576?' · TOO BIG for most email, send fewer photos':'');};
    sh.append(el('p',{text:'The certificate PDF is always included. Tick any photos to send with it. None are ticked to start with.'}));
    if(mine.length){
      const g=el('div',{style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px'});
      mine.forEach(p=>{const u=URL.createObjectURL(p.blob),cb=el('input',{type:'checkbox','aria-label':'Send '+p.label+' photo'});
        cb.onchange=()=>{cb.checked?picked.add(p.id):picked.delete(p.id);total();};
        const im=el('img',{src:u,alt:'',style:'width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px'});im.onload=()=>URL.revokeObjectURL(u);
        g.append(el('label',{style:'display:flex;flex-direction:column;gap:4px;align-items:center'},im,el('span',{class:'check'},cb,' '+p.label)));});
      sh.append(g);
      const nl=el('input',{type:'checkbox'});nl.onchange=()=>{noLoc=nl.checked;};
      sh.append(el('label',{class:'check'},nl,' Remove the location from the photos I send'));
    }else sh.append(el('p',{class:'muted',text:'There are no photos on this certificate yet.'}));
    total();sh.append(info,el('div',{class:'bar'},go_,btn('Cancel','',close)));
  },true);
}

/* the customer's own gallery, grouped by property */
function customerPhotoSection(c){
  const mine=photoCache.filter(p=>p.cust===c.id&&!p.kind);
  const sec=el('div',{class:'stack'},el('h3',{text:'Photos'+(mine.length?' ('+mine.length+')':'')}));
  if(!mine.length){sec.append(el('p',{class:'muted',text:'No photos yet. Take them from a certificate and they appear here.'}));return sec;}
  const groups=new Map();mine.forEach(p=>{const k=p.property||'Property';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);});
  groups.forEach((list,k)=>{sec.append(el('b',{text:k}),thumbs(list,()=>go('customers/'+c.id)));});
  return sec;
}

/* backups: photos go in as text so the file stays one piece */
const blobToB64=b=>new Promise(res=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.readAsDataURL(b);});
async function photosForBackup(){
  await loadPhotos();const out=[];
  for(const p of photoCache){const{id,blob,...r}=p;out.push({...r,data:await blobToB64(blob)});}
  return out;
}
async function restorePhotos(items,cmap,replace){
  if(replace)await clearStore('photos');
  const have=new Set((replace?[]:photoCache).map(p=>p.ref));let n=0;
  for(const it of items||[]){
    if(have.has(it.ref))continue;
    const{data,id,...r}=it;
    await put('photos',{...r,cust:cmap&&cmap.has(it.cust)?cmap.get(it.cust):null,blob:new Blob([b64ToU8(data)],{type:'image/jpeg'})});n++;
  }
  await loadPhotos();return n;
}
