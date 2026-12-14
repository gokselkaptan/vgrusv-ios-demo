'use strict';
const byId=id=>document.getElementById(id);
const messages=byId('messages'),draft=byId('draft'),panel=byId('verdiPanel');
function setTab(kind){
  const chat=kind==='chat';
  byId('chatView').hidden=!chat;byId('installView').hidden=chat;
  byId('chatTab').classList.toggle('active',chat);byId('installTab').classList.toggle('active',!chat);
  byId('chatTab').setAttribute('aria-selected',String(chat));
  byId('installTab').setAttribute('aria-selected',String(!chat));
}
byId('chatTab').addEventListener('click',()=>setTab('chat'));
byId('installTab').addEventListener('click',()=>setTab('install'));
byId('verdiButton').addEventListener('click',()=>{
 panel.hidden=!panel.hidden;byId('verdiButton').setAttribute('aria-expanded',String(!panel.hidden));
});
byId('sendButton').addEventListener('click',()=>{
 const text=draft.value.trim();if(!text)return;
 const item=document.createElement('div');item.className='bubble own';
 const sender=document.createElement('span');sender.className='sender';sender.textContent='Siz · yerel ön izleme';
 const body=document.createElement('span');body.textContent=text;
 const label=document.createElement('small');label.textContent='Gönderilmedi · yalnızca bu ekranda';
 item.append(sender,body,label);messages.append(item);messages.scrollTop=messages.scrollHeight;draft.value='';
});
byId('previewButton').addEventListener('click',()=>{
 const lang=byId('target').selectedOptions[0].textContent;
 byId('preview').textContent= draft.value.trim()
 ? 'Hedef dil: '+lang+'. VERDİ otomatik çeviri servisi bu demoda bağlı değil. Metniniz değiştirilmedi veya gönderilmedi.'
 : 'Önce bir mesaj yazın. Bu demoda otomatik çeviri henüz mevcut değil.';
});
if('serviceWorker' in navigator && location.protocol==='https:'){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}