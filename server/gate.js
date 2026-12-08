/* Invite-only lock for any small web app. Add to the page, first thing inside <body>:
     <script src="gate.js" data-app="APP-ID" data-name="App name" data-contact="you@example.com"></script>
   APP-ID is the short id shown on the Invite Keys page. Needs a signal the first time, then works offline.
   If the page has a Content-Security-Policy, add the service address to connect-src, and
   'unsafe-inline' to style-src. This keeps ordinary people out; it is not proof against a programmer. */
(function(){
  var me=document.currentScript,app=me.getAttribute('data-app'),name=me.getAttribute('data-name')||'This app',contact=me.getAttribute('data-contact')||'';
  var SERVICE=me.getAttribute('data-service')||'https://gazsafe-sync.pulse-shift.workers.dev',STORE='invitepass_'+app;
  var get=function(){try{return localStorage.getItem(STORE);}catch(e){return null;}};
  var set=function(v){try{if(v)localStorage.setItem(STORE,v);else localStorage.removeItem(STORE);}catch(e){}};
  var box=null,held=[];
  function call(path,body){
    return fetch(SERVICE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      .then(function(r){return r.json().then(function(d){if(!r.ok){var x=new Error(d.error||'Something went wrong');x.server=true;throw x;}return d;});});
  }
  function unlock(){if(!box)return;box.remove();box=null;held.forEach(function(e){e.inert=false;});}
  function lock(){
    if(box)return;
    if(!document.body)return document.addEventListener('DOMContentLoaded',lock);
    box=document.createElement('div');box.id='invitegate';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
    box.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#F4F6F9;color:#17212B;overflow:auto;padding:24px;font:18px/1.45 system-ui,-apple-system,sans-serif;text-align:center';
    var make=function(tag,text,css){var e=document.createElement(tag);if(text)e.textContent=text;if(css)e.style.cssText=css;return e;};
    var form=make('form','','max-width:420px;margin:8vh auto 0');
    var input=make('input','','width:100%;box-sizing:border-box;font:22px monospace;padding:14px;margin:12px 0;border:1px solid #9AA7B4;border-radius:10px;text-align:center;text-transform:uppercase');
    input.setAttribute('aria-label','Invite key');input.setAttribute('autocomplete','off');input.setAttribute('autocapitalize','characters');input.setAttribute('spellcheck','false');
    var button=make('button','Unlock','width:100%;font:600 20px system-ui,sans-serif;padding:14px;border:0;border-radius:10px;background:#1D5FA8;color:#fff');
    var msg=make('p','','color:#A32D2D;min-height:1.5em');msg.setAttribute('role','alert');
    form.append(make('h1',name+' is invite only','font-size:24px'),make('p','Type the invite key you were sent. You need a signal for this, once.'),input,button,msg);
    if(contact)form.append(make('p','No key? Email '+contact,'color:#556;font-size:15px'));
    form.onsubmit=function(ev){
      ev.preventDefault();var key=input.value.trim().toUpperCase().replace(/\s+/g,'');if(!key){msg.textContent='Type your invite key';return;}
      button.disabled=true;msg.textContent='';
      call('/key/claim',{app:app,key:key}).then(function(d){set(d.pass);unlock();})
        .catch(function(e){msg.textContent=e.server?e.message:'Cannot reach the key service. Check your signal and try again.';button.disabled=false;});
    };
    box.append(form);
    held=[].slice.call(document.body.children).filter(function(e){return e.tagName!=='SCRIPT';});
    document.body.append(box);held.forEach(function(e){e.inert=true;});
  }
  function check(){
    var pass=get();if(!pass)return lock();
    call('/key/check',{app:app,pass:pass}).then(function(d){if(d.ok)unlock();else{set(null);lock();}}).catch(function(){/* no signal: stay open */});
  }
  document.addEventListener('DOMContentLoaded',function(){if(box){held=[].slice.call(document.body.children).filter(function(e){return e!==box&&e.tagName!=='SCRIPT';});held.forEach(function(e){e.inert=true;});}});
  window.addEventListener('online',check);
  check();
})();
