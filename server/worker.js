// GazSafe sync service (beta). Holds each tester's records, separated by account. No secrets in this file.
const daysAgo=n=>new Date(Date.now()-n*864e5).toISOString();
const TYPES=['company','users','customers','certs','forms','prefs'], LETTERS='PLWMDRST';
const now=()=>new Date().toISOString();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)));
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
const cut=(v,n)=>String(v==null?'':v).slice(0,n);
class Stop extends Error{constructor(status,msg){super(msg);this.status=status;}}

export default{async scheduled(event,env,ctx){ctx.waitUntil(retryAlerts(env));},
  async fetch(req,env,ctx){
  const origin=req.headers.get('Origin')||'';
  const ok=(env.ALLOW_ORIGIN||'').split(',').includes(origin);
  const head={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(ok)Object.assign(head,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Max-Age':'86400'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:head});
  const send=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:head});
  const path=new URL(req.url).pathname;
  try{
    if(path==='/health')return send({ok:true,service:'gazsafe-sync'});
    if(req.method!=='POST')throw new Stop(404,'Not found');
    const text=await req.text();if(text.length>4_000_000)throw new Stop(413,'Too much in one go');
    let body;try{body=JSON.parse(text||'{}');}catch(e){throw new Stop(400,'Bad request');}
    const route=ROUTES[path];if(!route)throw new Stop(404,'Not found');
    return send(await route({req,env,ctx,body}));
  }catch(e){
    if(e instanceof Stop)return send({error:e.message},e.status);
    console.log(e.stack||e.message);
    ctx.waitUntil(addLog(env,null,'server-error',e.message,path).catch(()=>{}));
    return send({error:'The sync service had a problem. It will try again.'},500);
  }
}};

const q=(env,sql,...a)=>env.DB.prepare(sql).bind(...a);
const addLog=(env,account,kind,message,detail,version,platform)=>q(env,'INSERT INTO logs(at,account,kind,message,detail,version,platform) VALUES(?,?,?,?,?,?,?)',now(),account,cut(kind,30),cut(message,600),cut(detail,6000),cut(version,20),cut(platform,200)).run();
// phone alert through ntfy.sh. Never put customer or tester details in it.
// ntfy limits Cloudflare's shared addresses, so a refused alert waits and is tried again.
async function ping(env,title,message){
  if(!env.NTFY_TOPIC)return false;
  try{return(await fetch('https://ntfy.sh/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic:env.NTFY_TOPIC,title,message})})).ok;}
  catch(e){return false;}
}
async function alert_(env,title,message){
  const sent=await ping(env,title,message);
  if(!sent)await addLog(env,null,'alert-waiting',title,message);
  return sent;
}
async function retryAlerts(env){
  const rows=(await q(env,"SELECT id,message,detail FROM logs WHERE kind='alert-waiting' ORDER BY id LIMIT 5").all()).results;
  for(const r of rows){if(!await ping(env,r.message,r.detail))break;await q(env,"UPDATE logs SET kind='alert-sent' WHERE id=?",r.id).run();}
}
// at most `max` goes per key in `mins` minutes
async function limit(env,k,max,mins){
  const t=Date.now(),r=await q(env,'INSERT INTO tries(k,n,since) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN ?2-since>?3 THEN 1 ELSE n+1 END, since=CASE WHEN ?2-since>?3 THEN ?2 ELSE since END RETURNING n',k,t,mins*60000).first();
  if(r.n>max)throw new Stop(429,'Too many tries. Please wait a while and try again.');
}
const ip=req=>req.headers.get('CF-Connecting-IP')||'?';
async function auth(req,env){
  const m=/^Bearer ([0-9a-f]{48})$/.exec(req.headers.get('Authorization')||'');
  const d=m&&await q(env,'SELECT d.token_hash,d.account,d.letter,a.salt,a.pass_hash,a.email FROM devices d JOIN accounts a ON a.id=d.account WHERE d.token_hash=?',await sha(m[1])).first();
  if(!d)throw new Stop(401,'Please sign in again');
  return d;
}
const cleanEmail=e=>cut(e,200).trim().toLowerCase();
const goodPass=p=>/^[0-9a-f]{64}$/.test(p||'');
async function addDevice(env,account,b){
  const rows=(await q(env,'SELECT letter,last_seen FROM devices WHERE account=? ORDER BY last_seen',account).all()).results;
  const used=new Set(rows.map(r=>r.letter));
  let letter=LETTERS.includes(b.letter)&&b.letter&&!used.has(b.letter)?b.letter:[...LETTERS].find(x=>!used.has(x))||rows[0].letter;
  const token=rand();
  await q(env,'INSERT INTO devices(token_hash,account,label,letter,created,last_seen,version) VALUES(?,?,?,?,?,?,?)',await sha(token),account,cut(b.label,80),letter,now(),now(),cut(b.version,20)).run();
  return{token,letter};
}

/* ---------- invite keys ---------- */
const APP='gazsafe', MAX_DEVICES=3;
const cleanKey=k=>cut(k,60).trim().toUpperCase().replace(/\s+/g,'');
const hasAccess=async(env,account)=>!!await q(env,'SELECT 1 FROM keys WHERE app=? AND account=? AND revoked=0',APP,account).first();
async function keyState(env,app,code){
  const k=await q(env,'SELECT claimed,revoked FROM keys WHERE code=? AND app=?',code,app).first();
  return !k?'unknown':k.revoked?'off':k.claimed?'used':'new';
}
const KEY_SAYS={unknown:'That invite key is not right.',off:'That invite key has been switched off.',used:'That invite key has already been used. Each key is for one person.'};
// one statement, so two people can never take the same key
async function claimKey(env,code,account){
  const got=await q(env,'UPDATE keys SET claimed=?,account=? WHERE code=? AND app=? AND claimed IS NULL AND revoked=0 RETURNING code',now(),account,code,APP).first();
  if(!got){const s=await keyState(env,APP,code);throw new Stop(403,KEY_SAYS[s]||KEY_SAYS.unknown);}
}

const ROUTES={
  async '/key/status'({req,env,body}){
    await limit(env,'key:'+ip(req),30,60);
    return{state:await keyState(env,cut(body.app,40),cleanKey(body.key))};
  },
  // for apps without accounts: swap a key for a pass kept on the device, on up to 3 devices
  async '/key/claim'({req,env,body}){
    await limit(env,'key:'+ip(req),30,60);
    const app=cut(body.app,40),code=cleanKey(body.key);
    if(app===APP)throw new Stop(400,'This app signs in with an account');
    const k=await q(env,'UPDATE keys SET devices=devices+1,claimed=COALESCE(claimed,?),last_seen=? WHERE code=? AND app=? AND revoked=0 AND devices<? RETURNING code',now(),now(),code,app,MAX_DEVICES).first();
    if(!k){const s=await keyState(env,app,code);throw new Stop(403,s==='used'?'That key is already on '+MAX_DEVICES+' devices.':KEY_SAYS[s]||KEY_SAYS.unknown);}
    const pass=rand();
    await q(env,'INSERT INTO passes(token_hash,code,created) VALUES(?,?,?)',await sha(pass),code,now()).run();
    return{pass};
  },
  async '/key/check'({req,env,body}){
    await limit(env,'chk:'+ip(req),120,60);
    const k=await q(env,'SELECT k.code FROM passes p JOIN keys k ON k.code=p.code WHERE p.token_hash=? AND k.app=? AND k.revoked=0',await sha(cut(body.pass,100)),cut(body.app,40)).first();
    if(k)await q(env,'UPDATE keys SET last_seen=? WHERE code=?',now(),k.code).run();
    return{ok:!!k};
  },
  // does this signed-in person still have a key? A new key can be added here.
  async '/access'({req,env,body}){
    const d=await auth(req,env);
    let access=await hasAccess(env,d.account);
    if(!access&&body.invite){await limit(env,'key:'+ip(req),30,60);await claimKey(env,cleanKey(body.invite),d.account);access=true;}
    return{access};
  },
  // a certificate prefix belongs to one business for good, so two businesses can never issue the same number
  async '/prefix'({req,env,body}){
    const d=await auth(req,env);
    if(!await hasAccess(env,d.account))throw new Stop(402,'Your invite key is needed');
    await limit(env,'pre:'+d.account,30,60);
    const prefix=String(body.prefix||'').toUpperCase();
    if(!/^[A-Z0-9]{1,10}$/.test(prefix))throw new Stop(400,'A prefix is up to 10 letters or numbers');
    const owner=await sha('prefix|'+d.email);
    await q(env,'INSERT OR IGNORE INTO prefixes(prefix,owner,created) VALUES(?,?,?)',prefix,owner,now()).run();
    const p=await q(env,'SELECT owner FROM prefixes WHERE prefix=?',prefix).first();
    if(p.owner!==owner)throw new Stop(409,'Another business already uses the prefix '+prefix+'. Choose a different one.');
    return{ok:true};
  },
  async '/register'({req,env,ctx,body}){
    await limit(env,'reg:'+ip(req),10,60);
    const email=cleanEmail(body.email),code=cleanKey(body.invite);
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new Stop(400,'Please check the email address');
    if(!cut(body.name,100).trim())throw new Stop(400,'Please enter your name');
    if(!goodPass(body.pass))throw new Stop(400,'Please choose a password');
    if(!body.terms)throw new Stop(400,'Please accept the beta and privacy notice');
    if(await q(env,'SELECT 1 FROM accounts WHERE email=?',email).first())throw new Stop(409,'That email already has an account. Choose "I already have an account".');
    await claimKey(env,code,-1);
    const salt=rand();
    const a=await q(env,'INSERT INTO accounts(email,name,business,gas_safe_no,salt,pass_hash,created,terms,invite) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id',email,cut(body.name,100),cut(body.business,100),cut(body.gasSafe,40),salt,await sha(salt+body.pass),now(),cut(body.terms,20),code).first();
    await q(env,'UPDATE keys SET account=? WHERE code=?',a.id,code).run();
    const dev=await addDevice(env,a.id,body);
    await addLog(env,a.id,'registered','New tester registered','',body.version,body.label);
    ctx.waitUntil(alert_(env,'GazSafe: new tester','A new tester has registered. See the admin page.'));
    return{...dev,access:true};
  },
  async '/login'({req,env,body}){
    const email=cleanEmail(body.email);
    await limit(env,'in:'+email,10,15);await limit(env,'inip:'+ip(req),30,15);
    const a=await q(env,'SELECT id,salt,pass_hash FROM accounts WHERE email=?',email).first();
    if(!a||!goodPass(body.pass)||await sha(a.salt+body.pass)!==a.pass_hash)throw new Stop(403,'The email or password is not right');
    let access=await hasAccess(env,a.id);
    if(!access&&body.invite){await claimKey(env,cleanKey(body.invite),a.id);access=true;}
    return{...await addDevice(env,a.id,body),access};
  },
  async '/password'({req,env,body}){
    const d=await auth(req,env);
    if(!goodPass(body.old)||await sha(d.salt+body.old)!==d.pass_hash)throw new Stop(403,'The current password is not right');
    if(!goodPass(body.pass))throw new Stop(400,'Please choose a new password');
    await q(env,'UPDATE accounts SET pass_hash=? WHERE id=?',await sha(d.salt+body.pass),d.account).run();
    return{ok:true};
  },
  async '/signout'({req,env}){const d=await auth(req,env);await q(env,'DELETE FROM devices WHERE token_hash=?',d.token_hash).run();return{ok:true};},
  async '/delete-account'({req,env,ctx,body}){
    const d=await auth(req,env);
    if(!goodPass(body.pass)||await sha(d.salt+body.pass)!==d.pass_hash)throw new Stop(403,'The password is not right');
    await wipe(env,d.account);
    ctx.waitUntil(alert_(env,'GazSafe: tester left','A tester deleted their online account.'));
    return{ok:true};
  },
  // push this device's changes, then pull other devices' changes
  async '/sync'({req,env,body}){
    const d=await auth(req,env);
    if(!await hasAccess(env,d.account))throw new Stop(402,'Your invite key is needed');
    const out={saved:[],refused:[],records:[],since:Number(body.since)||0,more:false};
    for(const c of (Array.isArray(body.changes)?body.changes:[]).slice(0,8)){
      if(!TYPES.includes(c.type)||typeof c.uid!=='string'||c.uid.length>60)continue;
      const data=c.deleted?null:String(c.data||'');
      if(data&&data.length>1_950_000)throw new Stop(413,'One item is too large to sync');
      const old=await q(env,'SELECT seq,deleted,data FROM records WHERE account=? AND type=? AND uid=?',d.account,c.type,c.uid).first();
      if(old&&old.seq!==c.base){out.refused.push({type:c.type,uid:c.uid});continue;}
      if(old&&!old.deleted){ // keep earlier copies: every deletion, otherwise one a day
        const last=c.deleted?null:await q(env,'SELECT saved FROM history WHERE account=? AND type=? AND uid=? ORDER BY id DESC LIMIT 1',d.account,c.type,c.uid).first();
        if(!last||last.saved.slice(0,10)!==now().slice(0,10)){await q(env,'INSERT INTO history(account,type,uid,deleted,data,saved) VALUES(?,?,?,?,?,?)',d.account,c.type,c.uid,0,old.data,now()).run();
          await q(env,'DELETE FROM history WHERE account=? AND saved<?',d.account,daysAgo(90)).run();}
      }
      const r=await q(env,'INSERT OR REPLACE INTO records(account,type,uid,deleted,data,device,at) VALUES(?,?,?,?,?,?,?) RETURNING seq',d.account,c.type,c.uid,c.deleted?1:0,data,d.token_hash,now()).first();
      out.saved.push({type:c.type,uid:c.uid,seq:r.seq});
    }
    if(body.pull!==false){
      const rows=(await q(env,'SELECT seq,type,uid,deleted,data FROM records WHERE account=? AND seq>? ORDER BY seq LIMIT 60',d.account,out.since).all()).results;
      let size=0,n=0;
      for(const r of rows){
        if(n&&size>800_000)break;
        out.since=r.seq;n++;
        size+=(r.data||'').length;out.records.push({seq:r.seq,type:r.type,uid:r.uid,deleted:r.deleted,data:r.data});
      }
      out.more=n<rows.length||rows.length===60;
      await q(env,'UPDATE devices SET last_seen=?,version=? WHERE token_hash=?',now(),cut(body.version,20),d.token_hash).run();
    }
    return out;
  },
  // crash reports and "Report a problem"
  async '/log'({req,env,ctx,body}){
    await limit(env,'log:'+ip(req),60,60);await limit(env,'log:all',2000,1440);
    let account=null;try{account=(await auth(req,env)).account;}catch(e){}
    await q(env,'DELETE FROM logs WHERE at<?',daysAgo(90)).run();
    const list=(Array.isArray(body.entries)?body.entries:[]).slice(0,10);
    for(const x of list)await addLog(env,account,x.kind==='report'?'report':'crash',x.message,x.detail,body.version,body.platform);
    if(list.some(x=>x.kind==='report'))ctx.waitUntil(alert_(env,'GazSafe: problem reported','A tester sent a problem report. See the admin page.'));
    else if(list.length){const first=await q(env,"INSERT INTO tries(k,n,since) VALUES('crash-alert',1,?1) ON CONFLICT(k) DO UPDATE SET n=1,since=?1 WHERE ?1-since>3600000 RETURNING n",Date.now()).first();
      if(first)ctx.waitUntil(alert_(env,'GazSafe: app error','An error was logged. See the admin page.'));}
    return{ok:true};
  },
  // owner only
  async '/admin'({req,env,ctx,body}){
    await limit(env,'admin:'+ip(req),120,15);
    if(!env.ADMIN_HASH||await sha(cut(body.key,100))!==env.ADMIN_HASH)throw new Stop(403,'Wrong admin key');
    const id=Number(body.account)||0,all=async(sql,...a)=>(await q(env,sql,...a).all()).results;
    if(body.do==='overview')return{
      testers:await all("SELECT a.id,a.name,a.business,a.email,a.gas_safe_no,a.created,(SELECT COUNT(*) FROM devices WHERE account=a.id) devices,(SELECT MAX(last_seen) FROM devices WHERE account=a.id) last_seen,(SELECT MAX(version) FROM devices WHERE account=a.id) version,(SELECT COUNT(*) FROM records WHERE account=a.id AND deleted=0 AND type='certs') certs,(SELECT COUNT(*) FROM records WHERE account=a.id AND deleted=0 AND type='customers') customers FROM accounts a ORDER BY a.id"),
      logs:await all('SELECT l.at,l.kind,l.message,l.detail,l.version,l.platform,a.name FROM logs l LEFT JOIN accounts a ON a.id=l.account ORDER BY l.id DESC LIMIT 100')};
    if(body.do==='reset'){if(!goodPass(body.pass))throw new Stop(400,'Bad password');const salt=rand();
      await q(env,'UPDATE accounts SET salt=?,pass_hash=? WHERE id=?',salt,await sha(salt+body.pass),id).run();await q(env,'DELETE FROM devices WHERE account=?',id).run();return{ok:true};}
    if(body.do==='export')return{account:await q(env,'SELECT id,name,business,email,gas_safe_no,created,terms FROM accounts WHERE id=?',id).first(),
      records:await all('SELECT type,uid,deleted,data,at FROM records WHERE account=?',id),earlier:await all('SELECT type,uid,data,saved FROM history WHERE account=? ORDER BY id DESC LIMIT 500',id)};
    if(body.do==='delete'){await wipe(env,id);return{ok:true};}
    if(body.do==='test-alert')return{ok:true,delivered:await alert_(env,'GazSafe: test alert','Alerts are working.')};
    throw new Stop(400,'Unknown');
  }
};
async function wipe(env,id){
  await env.DB.batch(['records','history','devices','logs'].map(t=>q(env,'DELETE FROM '+t+' WHERE account=?',id)).concat(q(env,'DELETE FROM accounts WHERE id=?',id)));
}
