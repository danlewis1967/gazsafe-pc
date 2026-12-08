"use strict";
/* Phone layout or desktop layout. By default the screen size decides; the Dashboard has a switch. */
const isPhoneDevice=()=>matchMedia('(pointer: coarse)').matches&&Math.min(screen.width,screen.height)<=600;
const isMobile=()=>{const c=ls.get('layout');return c?c==='mobile':isPhoneDevice()||window.innerWidth<=600;};
let shownMobile=null;
function applyLayout(){
  shownMobile=isMobile();
  document.documentElement.classList.toggle('mobile',shownMobile);
  /* "desktop version" on a phone: draw a wide page and let the phone shrink it, as websites do */
  const v=document.querySelector('meta[name=viewport]');
  v.setAttribute('content',!shownMobile&&isPhoneDevice()?'width=1280':'width=device-width, initial-scale=1, viewport-fit=cover');
}
function setLayout(v){ls.set('layout',v);applyLayout();render();window.scrollTo(0,0);}
function layoutSwitch(){
  const b=el('div',{class:'layoutpick'},el('span',{class:'muted',text:'Screen layout'}));
  b.append(chipsRow([['mobile','Mobile version'],['desktop','Desktop version']],isMobile()?'mobile':'desktop',setLayout));
  return b;
}
applyLayout();
/* turning the phone or resizing the window can change layout: keep anything half typed into a form */
window.addEventListener('resize',async()=>{
  if(isMobile()===shownMobile)return;
  const typed=[...document.querySelectorAll('#main form [name]')].map(i=>[i.name,i.value]);
  applyLayout();await render();
  typed.forEach(([n,v])=>{const i=document.querySelector('#main form [name="'+n+'"]');if(i)i.value=v;});
});
