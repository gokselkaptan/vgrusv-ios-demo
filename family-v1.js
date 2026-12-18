'use strict';
// Family Connect v1.0 ALFA: experimental public MQTT test broker, device-signed encrypted messages.
// This is not a production-grade family authentication or communications service.
const BROKER='wss://broker.emqx.io:8084/mqtt';
const $=id=>document.getElementById(id);
const enc=new TextEncoder(),dec=new TextDecoder();
let ws=null,roomKey=null,topic=null,callSlug=null,active=false,subscribed=false,roomEpoch=0;
let reconnectTimer=null,pingTimer=null,device=null,identityPromise=null,translationDraft=null;
const clientId='fc10_'+hex(crypto.getRandomValues(new Uint8Array(12)));
let trusted=new Set(),members=new Map(),queued=new Map(),seen=new Set(),helloSeen=new Set();
const ownStatus=new Map();
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
function b64(bytes){let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);}
function unb64(s){return Uint8Array.from(atob(s),ch=>ch.charCodeAt(0));}
function b64u(bytes){return b64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unb64u(value){if(!/^[a-zA-Z0-9_-]{43}$/.test(value))throw Error('Davet bağlantısı eksik veya geçersiz.');return unb64(value.replace(/-/g,'+').replace(/_/g,'/')+'=');}
function readStore(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function saveStore(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
function roomStore(suffix){return 'familyconnect_v1_'+suffix+'_'+topic;}
function prettyId(id){return id.slice(0,4)+'-'+id.slice(4,8)+'-'+id.slice(8,12)+'-'+id.slice(12,16);}
function dbOpen(){return new Promise((resolve,reject)=>{
 const req=indexedDB.open('family-connect-device-v1',1);
 req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('keys'))req.result.createObjectStore('keys');};
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('Kimlik veritabanı açılamadı.'));
});}
function dbGet(db,key){return new Promise((resolve,reject)=>{
 const t=db.transaction('keys','readonly'),req=t.objectStore('keys').get(key);
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});}
function dbPut(db,key,value){return new Promise((resolve,reject)=>{
 const t=db.transaction('keys','readwrite');t.objectStore('keys').put(value,key);
 t.oncomplete=resolve;t.onerror=()=>reject(t.error);
});}
async function initIdentity(){
 if(device)return device;
 if(identityPromise)return identityPromise;
 identityPromise=(async()=>{
  if(!crypto.subtle||!indexedDB)throw Error('Cihazınız güvenli kimlik depolamayı desteklemiyor.');
  const db=await dbOpen();
  let pair=await dbGet(db,'device');
  if(!pair){pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);await dbPut(db,'device',pair);}
  const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);
  const pub={kty:'EC',crv:'P-256',x:jwk.x,y:jwk.y};
  const fingerprint=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(pub.x+':'+pub.y))));
  device={pair,pub,fingerprint};
  $('deviceIdentity').textContent='Bu cihazın kimlik izi: '+prettyId(fingerprint)+' (karşı telefonda karşılaştırın)';
  db.close();return device;
 })();
 try{return await identityPromise;}catch(e){identityPromise=null;throw e;}
}
function textLen(str){return enc.encode(str).length;}
function mqttText(value){const s=enc.encode(value);if(s.length>65535)throw Error('MQTT metni çok uzun.');return Uint8Array.of(s.length>>8,s.length&255,...s);}
function join(...arrays){const out=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let p=0;for(const a of arrays){out.set(a,p);p+=a.length;}return out;}
function frame(type,payload){const len=[];let n=payload.length;do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;len.push(b);}while(n);return join(Uint8Array.of(type,...len),payload);}
function connectPacket(){return frame(0x10,join(mqttText('MQTT'),Uint8Array.of(4,2,0,45),mqttText(clientId)));}
function subscribePacket(){return frame(0x82,join(Uint8Array.of(0,1),mqttText(topic),Uint8Array.of(0)));}
function publishPacket(text){return frame(0x30,join(mqttText(topic),enc.encode(text)));}
function updateSend(){const hasPeer=[...members.keys()].some(id=>trusted.has(id));$('send').disabled=!subscribed||!hasPeer;}
function state(msg){$('connection').textContent=msg;updateSend();}
function cleanTimers(){if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}if(pingTimer){clearInterval(pingTimer);pingTimer=null;}}
function leave(){
 roomEpoch++;active=false;subscribed=false;cleanTimers();
 if(ws){const old=ws;ws=null;try{old.close();}catch{}}
 topic=null;roomKey=null;callSlug=null;seen.clear();helloSeen.clear();queued.clear();trusted.clear();members.clear();ownStatus.clear();
 $('room').hidden=true;$('setup').hidden=false;
 history.replaceState(null,'',location.pathname+location.search);
 $('members').replaceChildren();$('messages').replaceChildren();
 state('Oda kapatıldı.');
}
async function makeEnvelope(kind,payload){
 if(!device||!roomKey)throw Error('Oda veya cihaz kimliği hazır değil.');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const plaintext=enc.encode(JSON.stringify({kind,...payload}));
 if(plaintext.length>1600)throw Error('Mesaj sınırı aşıldı.');
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(topic)},roomKey,plaintext));
 const obj={v:2,id:b64u(crypto.getRandomValues(new Uint8Array(12))),from:device.fingerprint,pub:device.pub,iv:b64(iv),ct:b64(ct)};
 const sigData=enc.encode([obj.v,obj.id,obj.from,obj.iv,obj.ct].join('|'));
 obj.sig=b64(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},device.pair.privateKey,sigData)));
 return obj;
}
async function verifyAndDecrypt(obj){
 if(!obj||obj.v!==2||typeof obj.id!=='string'||typeof obj.from!=='string'||typeof obj.ct!=='string'||typeof obj.sig!=='string'||typeof obj.iv!=='string'||!obj.pub)return null;
 if(!/^[0-9a-f]{64}$/.test(obj.from)||obj.ct.length>5000||obj.sig.length>200||obj.id.length>80)return null;
 const p=obj.pub;
 if(p.kty!=='EC'||p.crv!=='P-256'||typeof p.x!=='string'||typeof p.y!=='string'||p.x.length>64||p.y.length>64)return null;
 const fingerprint=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(p.x+':'+p.y))));
 if(fingerprint!==obj.from)return null;
 const pk=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:p.x,y:p.y},{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
 const sigData=enc.encode([obj.v,obj.id,obj.from,obj.iv,obj.ct].join('|'));
 const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pk,unb64(obj.sig),sigData);
 if(!valid)return null;
 const iv=unb64(obj.iv),ct=unb64(obj.ct);
 if(iv.length!==12||ct.length>2500)return null;
 const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(topic)},roomKey,ct);
 const payload=JSON.parse(dec.decode(plaintext));
 if(!payload||!['hello','chat','delivered','read'].includes(payload.kind))return null;
 return payload;
}
async function emit(kind,payload){
 const obj=await makeEnvelope(kind,payload);
 if(!subscribed||!ws||ws.readyState!==1)throw Error('Mesaj aktarım sunucusuna bağlı değil.');
 ws.send(publishPacket(JSON.stringify(obj)));
 return obj;
}
function persistChat(obj){
 const key=roomStore('history');
 const list=readStore(key,[]);
 if(!Array.isArray(list))return false;
 if(!list.some(item=>item.id===obj.id))list.push(obj);
 return saveStore(key,list.slice(-100));
}
function renderMessage(text,name,own,id,restored){
 const box=document.createElement('div');box.className='bubble '+(own?'own':'');
 const label=document.createElement('span');label.className='sender';
 label.textContent=(name||'Aile cihazı').slice(0,30);
 const body=document.createElement('span');body.textContent=text;
 box.append(label,body);
 const foot=document.createElement('small');foot.className='receipt';
 if(own){
  foot.textContent=restored?'Bu cihazdan gönderilmiş':'Gönderme denendi · teslim onayı bekleniyor';
  ownStatus.set(id,foot);
 }else{
  const read=document.createElement('button');read.className='mini';read.textContent='✓ Okundu bildir';
  read.addEventListener('click',async()=>{
   try{await emit('read',{ref:id});read.disabled=true;read.textContent='✓ Okundu bildirildi';}
   catch(e){state('Okundu bildirimi gönderilemedi: '+e.message);}
  });
  foot.append(read);
 }
 box.append(foot);$('messages').append(box);$('messages').scrollTop=$('messages').scrollHeight;
}
function setReceipt(ref,kind){
 const el=ownStatus.get(ref);
 if(!el)return;
 if(kind==='read'){el.textContent='✓✓ Okundu';el.dataset.done='read';}
 else if(el.dataset.done!=='read')el.textContent='✓✓ Karşı cihaz aldı';
}
function setMembers(){
 const parent=$('members');parent.replaceChildren();
 if(members.size===0){const text=document.createElement('p');text.className='sub';text.textContent='Henüz karşı cihaz görülmedi. Diğer telefonda özel daveti açın.';parent.append(text);}
 for(const [id,person] of members){
  const row=document.createElement('div');row.className='member';
  const name=document.createElement('strong');name.textContent=person.name+' · '+prettyId(id);
  const stat=document.createElement('small');stat.textContent=trusted.has(id)?'Bu cihaz onaylı':'ONAY BEKLİYOR — kimlik izini karşılaştırın';
  row.append(name,stat);
  const btn=document.createElement('button');btn.className='mini';
  if(trusted.has(id)){btn.textContent='Onayı kaldır';btn.addEventListener('click',()=>{
    if(!confirm('Bu işlem yalnızca bu tarayıcıdaki izni kaldırır. Kişinin daha önce öğrendiği oda şifreleme anahtarını geri ALMAZ. Güvenlik sorunu varsa tamamen yeni oda oluşturmalısınız. Devam?'))return;
    trusted.delete(id);saveStore(roomStore('trusted'),[...trusted]);setMembers();updateSend();
   });
  }else{
   btn.textContent='Bu cihazı onayla';
   btn.addEventListener('click',async()=>{
    if(!confirm(person.name+' ('+prettyId(id)+') cihazını tanıdığınızdan ve kimlik izini karşılaştırdığınızdan emin misiniz?'))return;
    trusted.add(id);saveStore(roomStore('trusted'),[...trusted]);setMembers();updateSend();
    const pending=queued.get(id)||[];queued.delete(id);
    for(const saved of pending){seen.delete(saved.id);await receiveEnvelope(saved,false);}
    // Let the other device discover this session after authorization.
    announce().catch(()=>{});
   });
  }
  row.append(btn);parent.append(row);
 }
 updateSend();
}
async function announce(){
 if(!subscribed||!device)return;
 await emit('hello',{name:($('roomName').value.trim()||'Aile üyesi').slice(0,30)});
}
async function receiveEnvelope(obj,restored=false){
 if(!active||!roomKey)return;
 if(!restored&&seen.has(obj.id))return;
 let data;try{data=await verifyAndDecrypt(obj);}catch{return;}
 if(!data)return;
 if(!restored){seen.add(obj.id);if(seen.size>800)seen.clear();}
 if(obj.from===device.fingerprint){if(restored&&data.kind==='chat')renderMessage(data.text,data.name||'Ben',true,obj.id,true);return;}
 const newMember=!members.has(obj.from);
 const name=typeof data.name==='string'?data.name.slice(0,30):((members.get(obj.from)||{}).name||'Aile üyesi');
 if(newMember)members.set(obj.from,{name});else if(data.name)members.get(obj.from).name=name;
 if(newMember)setMembers();
 if(data.kind==='hello'){
  if(!restored&&!helloSeen.has(obj.from)){helloSeen.add(obj.from);announce().catch(()=>{});}
  return;
 }
 if(!trusted.has(obj.from)){
  if(!restored){const pending=queued.get(obj.from)||[];if(pending.length<30)pending.push(obj);queued.set(obj.from,pending);}
  return;
 }
 if(data.kind==='chat'){
  if(typeof data.text!=='string'||data.text.length>600)return;
  if(!restored)persistChat(obj);
  renderMessage(data.text,name,false,obj.id,restored);
  if(!restored)emit('delivered',{ref:obj.id}).catch(()=>{});
 }else if((data.kind==='read'||data.kind==='delivered')&&typeof data.ref==='string'){
  setReceipt(data.ref,data.kind);
 }
}
async function restoreHistory(){
 const list=readStore(roomStore('history'),[]);
 if(!Array.isArray(list))return;
 for(const obj of list.slice(-100))await receiveEnvelope(obj,true);
}
function scheduleReconnect(epoch){
 if(!active||epoch!==roomEpoch||reconnectTimer)return;
 reconnectTimer=setTimeout(()=>{reconnectTimer=null;openBroker(epoch);},3500);
}
function onPackets(bytes){
 let pos=0;
 while(pos<bytes.length){
  const type=bytes[pos++]>>4;
  let len=0,mul=1,next;
  do{if(pos>=bytes.length)throw Error('Eksik MQTT paketi');next=bytes[pos++];len+=(next&127)*mul;mul*=128;if(mul>268435456)throw Error('MQTT paket uzunluğu geçersiz.');}while(next&128);
  if(pos+len>bytes.length)throw Error('Eksik MQTT veri paketi.');
  const b=bytes.subarray(pos,pos+len);pos+=len;
  if(type===2){
   if(b.length<2||b[1]!==0)throw Error('Test brokerı bağlantıyı reddetti.');
   if(ws&&ws.readyState===1)ws.send(subscribePacket());
  }else if(type===9){
   if(b.length<3||b[2]===128)throw Error('Test brokerı oda aboneliğini reddetti.');
   subscribed=true;state('🟢 Mesaj sunucusuna bağlı · cihaz onayı bekleniyor / sohbet hazır');
   announce().catch(()=>{});
  }else if(type===3){
   if(b.length<2||b.length>12000)continue;
   const n=(b[0]<<8)|b[1];if(n+2>b.length)continue;
   if(dec.decode(b.subarray(2,2+n))===topic)receiveEnvelope(JSON.parse(dec.decode(b.subarray(2+n))),false).catch(()=>{});
  }
 }
}
function openBroker(epoch){
 if(!active||epoch!==roomEpoch)return;
 subscribed=false;state('İnternet mesaj sunucusuna bağlanılıyor...');
 let socket;
 try{socket=new WebSocket(BROKER,'mqtt');socket.binaryType='arraybuffer';}
 catch{state('WebSocket desteklenmiyor.');scheduleReconnect(epoch);return;}
 ws=socket;
 socket.onopen=()=>{
  if(epoch!==roomEpoch)return;
  socket.send(connectPacket());state('Sunucu açık, odaya bağlanılıyor...');
  pingTimer=setInterval(()=>{if(socket.readyState===1)socket.send(Uint8Array.of(0xc0,0));},20000);
 };
 socket.onmessage=async event=>{
  if(epoch!==roomEpoch)return;
  try{
   const b=event.data instanceof ArrayBuffer?new Uint8Array(event.data):new Uint8Array(await event.data.arrayBuffer());
   onPackets(b);
  }catch(e){state('Aktarım protokolü hatası: '+e.message);}
 };
 socket.onerror=()=>{if(epoch===roomEpoch)state('Test sunucusunda bağlantı hatası.');};
 socket.onclose=()=>{
  if(epoch!==roomEpoch)return;
  subscribed=false;
  if(pingTimer){clearInterval(pingTimer);pingTimer=null;}
  state('Sunucu bağlantısı kesildi · yeniden deneniyor; çevrimdışı mesaj teslim edilmeyebilir.');
  scheduleReconnect(epoch);
 };
}
async function enter(secret){
 await initIdentity();
 leave();
 const bytes=unb64u(secret);
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 topic='familyconnect_v1_'+hex(digest.subarray(0,20));
 const callDigest=new Uint8Array(await crypto.subtle.digest('SHA-256',join(bytes,enc.encode('FAMILY_V1_JITSI'))));
 callSlug=hex(callDigest).slice(0,32);
 roomKey=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
 const url=new URL(location.href);url.hash='room='+secret;
 history.replaceState(null,'',url.pathname+url.search+url.hash);
 $('invite').value=url.href;
 $('roomName').value=$('nickname').value.trim()||readStore('fc_v1_name','');
 trusted=new Set(readStore(roomStore('trusted'),[]));
 $('room').hidden=false;$('setup').hidden=true;active=true;
 const epoch=++roomEpoch;
 setMembers();state('Oda açıldı, yerel şifreli geçmiş okunuyor...');
 await restoreHistory();openBroker(epoch);
}
async function sendChat(){
 const text=$('draft').value.trim();
 if(!text)return;
 if(text.length>600){state('Mesaj çok uzun (en çok 600 karakter).');return;}
 if(!subscribed||!ws||ws.readyState!==1){state('Sunucuya bağlı değil; çevrimdışı gönderim desteklenmiyor.');return;}
 if(![...members.keys()].some(id=>trusted.has(id))){state('Önce karşı cihazı onaylayın.');return;}
 const name=($('roomName').value.trim()||'Aile üyesi').slice(0,30);
 saveStore('fc_v1_name',name);
 const obj=await emit('chat',{name,text});
 persistChat(obj);
 renderMessage(text,name,true,obj.id,false);
 $('draft').value='';
}
async function localTranslate(){
 const sourceLanguage=$('sourceLang').value,targetLanguage=$('targetLang').value;
 const input=$('draft').value.trim();
 if(!input){$('translationResult').textContent='Önce bir mesaj yazın.';return;}
 if(sourceLanguage===targetLanguage){$('translationResult').textContent='Kaynak ve hedef dil aynı.';return;}
 if(!('Translator' in window)){$('translationResult').textContent='Bu telefonda/tarayıcıda yerel çeviri API’si bulunamadı. Harici çeviri düğmesini sadece izin verirseniz kullanabilirsiniz.';return;}
 try{
  $('translationResult').textContent='Cihazdaki çeviri modeli hazırlanıyor (ilk defa indirilebilir)...';
  const translator=await window.Translator.create({sourceLanguage,targetLanguage});
  translationDraft=await translator.translate(input);
  $('translationResult').textContent='Yerel çeviri: '+translationDraft;
  $('applyTranslation').disabled=false;
  if(translator.destroy)translator.destroy();
 }catch(e){$('translationResult').textContent='Yerel çeviri yapılamadı: '+e.message;}
}
function externalTranslate(){
 const text=$('draft').value.trim();
 if(!text){$('translationResult').textContent='Önce bir mesaj yazın.';return;}
 if(!confirm('Mesaj metni üçüncü taraf Google Translate hizmetine gönderilecek. Bu işlem Family Connect içinde değildir. Gizli içerikler için kullanmayın. Devam?'))return;
 const url='https://translate.google.com/?sl='+$('sourceLang').value+'&tl='+$('targetLang').value+'&text='+encodeURIComponent(text)+'&op=translate';
 window.open(url,'_blank','noopener,noreferrer');
}
function callLink(){
 if(!topic||!callSlug)throw Error('Önce aile odasına katılın.');
 return 'https://meet.jit.si/FamilyConnect'+callSlug;
}
function openCall(audio){
 if(!confirm('Harici Jitsi Meet açılacak; cihazınızın mikrofon/kamera izinlerini ve bağlantı meta verilerini Jitsi işleyebilir. Oda oluşturan kişi için hesap girişi istenebilir. Devam?'))return;
 const link=callLink()+(audio?'#config.startWithVideoMuted=true':'');
 window.open(link,'_blank','noopener,noreferrer');
}
function selectInvite(){const f=$('invite');f.removeAttribute('readonly');f.focus();f.select();f.setSelectionRange(0,f.value.length);f.setAttribute('readonly','readonly');}
async function copyInvite(){try{await navigator.clipboard.writeText($('invite').value);state('Özel davet bağlantısı kopyalandı. Sadece aile üyesine gönderin.');}catch{selectInvite();state('Bağlantıyı seçtik. Uzun basıp Kopyala deyin.');}}
$('createRoom').addEventListener('click',()=>{const bytes=crypto.getRandomValues(new Uint8Array(32));enter(b64u(bytes)).catch(e=>{$('room').hidden=false;$('setup').hidden=true;state('Oda açılamadı: '+e.message);});});
$('copyInvite').addEventListener('click',copyInvite);
$('selectInvite').addEventListener('click',selectInvite);
$('shareInvite').addEventListener('click',async()=>{
 const url=$('invite').value;
 if(navigator.share){try{await navigator.share({text:url});return;}catch(e){if(e&&e.name==='AbortError')return;}}
 await copyInvite();
});
$('send').addEventListener('click',()=>sendChat().catch(e=>state('Mesaj gönderilemedi: '+e.message)));
$('clearHistory').addEventListener('click',()=>{
 if(!topic||!confirm('Bu telefondaki şifreli mesaj geçmişini kalıcı olarak silmek istediğinizden emin misiniz?'))return;
 try{localStorage.removeItem(roomStore('history'));}catch{}
 ownStatus.clear();$('messages').replaceChildren();state('Bu cihazdaki geçmiş silindi. Karşı cihazın geçmişi silinmez.');
});
$('exitRoom').addEventListener('click',leave);
$('roomName').addEventListener('change',()=>{saveStore('fc_v1_name',$('roomName').value.trim().slice(0,30));announce().catch(()=>{});});
$('translateDraft').addEventListener('click',()=>localTranslate().catch(e=>$('translationResult').textContent=e.message));
$('applyTranslation').addEventListener('click',()=>{
 if(!translationDraft)return;
 $('draft').value=translationDraft;$('applyTranslation').disabled=true;
 $('translationResult').textContent='Çeviri mesaja uygulandı. Göndermeden önce kontrol edin.';
 translationDraft=null;
});
$('externalTranslation').addEventListener('click',externalTranslate);
$('voiceCall').addEventListener('click',()=>openCall(true));
$('videoCall').addEventListener('click',()=>openCall(false));
$('copyCall').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(callLink());state('Jitsi görüşme bağlantısı kopyalandı. Sadece aile üyesine gönderin.');}
 catch(e){state('Görüşme bağlantısı kopyalanamadı. '+e.message);}
});
window.addEventListener('load',()=>{
 const match=location.hash.match(/^#room=([A-Za-z0-9_-]{43})$/);
 if(match)enter(match[1]).catch(e=>{$('room').hidden=false;$('setup').hidden=true;state('Davet açılamadı: '+e.message);});
 else initIdentity().catch(e=>$('deviceIdentity').textContent='Cihaz kimliği hatası: '+e.message);
});
