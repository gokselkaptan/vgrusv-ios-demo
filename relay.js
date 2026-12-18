'use strict';
// Family Connect browser-only trial: public MQTT test broker, encrypted room messages.
// NOT a production messaging service, audited E2EE system or guaranteed delivery.
const BROKER='wss://broker.emqx.io:8084/mqtt';
const el=id=>document.getElementById(id);
const enc=new TextEncoder(),dec=new TextDecoder();
let socket=null,roomKey=null,topic=null,active=false,subscribed=false;
let reconnectTimer=null,pingTimer=null,roomGeneration=0;
const senderId=hex(crypto.getRandomValues(new Uint8Array(12)));
const seen=new Set();
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
function base64url(bytes){let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unbase64url(value){if(!/^[A-Za-z0-9_-]{43}$/.test(value))throw Error('Davet bağlantısı geçersiz.');const s=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'=');return Uint8Array.from(s,c=>c.charCodeAt(0));}
function mqttText(value){const s=enc.encode(value);if(s.length>65535)throw Error('Metin çok uzun');return Uint8Array.of(s.length>>8,s.length&255,...s);}
function join(...parts){const all=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){all.set(p,at);at+=p.length;}return all;}
function frame(type,payload){const len=[];let x=payload.length;do{let b=x%128;x=Math.floor(x/128);if(x)b|=128;len.push(b);}while(x);return join(Uint8Array.of(type,...len),payload);}
function connectPacket(){return frame(0x10,join(mqttText('MQTT'),Uint8Array.of(4,2,0,45),mqttText('fc_test_'+senderId)));}
function subscribePacket(){return frame(0x82,join(Uint8Array.of(0,1),mqttText(topic),Uint8Array.of(0)));}
function publishPacket(text){return frame(0x30,join(mqttText(topic),enc.encode(text)));}
function state(value){el('connection').textContent=value;el('send').disabled=!subscribed;}
function bubble(text,own,name){
 const p=document.createElement('div');p.className='bubble '+(own?'own':'');
 const label=document.createElement('span');label.className='sender';label.textContent=name;
 const body=document.createElement('span');body.textContent=text;
 p.append(label,body);el('messages').append(p);el('messages').scrollTop=el('messages').scrollHeight;
}
function cleanTimers(){if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}if(pingTimer){clearInterval(pingTimer);pingTimer=null;}}
function leave(){
 active=false;subscribed=false;roomGeneration++;cleanTimers();
 if(socket){const old=socket;socket=null;try{old.close();}catch{}}
 roomKey=null;topic=null;seen.clear();el('send').disabled=true;
 el('room').hidden=true;el('setup').hidden=false;
 history.replaceState(null,'',location.pathname+location.search);
 state('Oda kapatıldı');
}
function scheduleReconnect(generation){
 if(!active||generation!==roomGeneration||reconnectTimer)return;
 reconnectTimer=setTimeout(()=>{reconnectTimer=null;openBroker(generation);},3500);
}
function onPacket(bytes){
 let at=0;
 while(at<bytes.length){
  const type=bytes[at]>>4;at++;
  let remaining=0,mult=1,next;
  do{
   if(at>=bytes.length)throw Error('MQTT eksik paket');
   next=bytes[at++];remaining+=(next&127)*mult;mult*=128;
   if(mult>128*128*128*128)throw Error('MQTT uzunluk hatası');
  }while(next&128);
  if(at+remaining>bytes.length)throw Error('MQTT eksik içerik');
  const b=bytes.subarray(at,at+remaining);at+=remaining;
  if(type===2){
   if(b.length<2||b[1]!==0)throw Error('Test sunucusu MQTT bağlantısını reddetti');
   if(socket&&socket.readyState===1)socket.send(subscribePacket());
  }else if(type===9){
   if(b.length<3||b[2]===128)throw Error('Test sunucusu odaya aboneliği reddetti');
   subscribed=true;state('🟢 Mesaj aktarım sunucusuna bağlandı · başka telefondan test mesajı bekleniyor');
  }else if(type===3){
   if(b.length<2)return;
   const n=(b[0]<<8)|b[1];if(n+2>b.length)return;
   const t=dec.decode(b.subarray(2,2+n));
   if(t===topic)receive(dec.decode(b.subarray(2+n))).catch(()=>{});
  }
 }
}
function openBroker(generation){
 if(!active||generation!==roomGeneration)return;
 subscribed=false;state('Test sunucusuna bağlanılıyor...');
 let ws;
 try{ws=new WebSocket(BROKER,'mqtt');ws.binaryType='arraybuffer';}catch{
  state('WebSocket açılamadı. Chrome/Safari internet erişimini kontrol edin.');scheduleReconnect(generation);return;
 }
 socket=ws;
 ws.onopen=()=>{if(generation!==roomGeneration)return;ws.send(connectPacket());state('Sunucu açık · odaya abone olunuyor...');pingTimer=setInterval(()=>{if(ws.readyState===1)ws.send(Uint8Array.of(0xc0,0));},20000);};
 ws.onmessage=async event=>{if(generation!==roomGeneration)return;try{
  const data=event.data instanceof ArrayBuffer?new Uint8Array(event.data):new Uint8Array(await event.data.arrayBuffer());
  onPacket(data);
 }catch(e){state('Protokol hatası: '+e.message);}};
 ws.onerror=()=>{if(generation===roomGeneration)state('Sunucu bağlantı hatası; yeniden denenecek.');};
 ws.onclose=()=>{if(generation!==roomGeneration)return;subscribed=false;if(pingTimer){clearInterval(pingTimer);pingTimer=null;}state('Bağlantı koptu · otomatik yeniden bağlanılıyor. Mesaj teslimi garanti değildir.');scheduleReconnect(generation);};
}
async function enter(raw){
 if(!crypto.subtle)throw Error('Bu tarayıcı güvenli şifreleme API desteği sunmuyor');
 leave();
 const bytes=unbase64url(raw);
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 topic='familyconnect_demo_v09_'+hex(digest.subarray(0,20));
 roomKey=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
 const url=new URL(location.href);url.hash='room='+raw;
 history.replaceState(null,'',url.pathname+url.search+url.hash);
 el('invite').value=url.href;
 el('roomName').value=el('nickname').value.trim();
 el('setup').hidden=true;el('room').hidden=false;
 active=true;const generation=++roomGeneration;state('Oda açıldı, sunucuya bağlanılıyor...');openBroker(generation);
}
async function receive(json){
 if(!roomKey)return;
 let obj;try{obj=JSON.parse(json);}catch{return;}
 if(!obj||obj.v!==1||typeof obj.id!=='string'||typeof obj.iv!=='string'||typeof obj.ct!=='string'||typeof obj.from!=='string')return;
 if(obj.from===senderId||seen.has(obj.id)||obj.ct.length>5000)return;
 try{
  const iv=Uint8Array.from(atob(obj.iv),c=>c.charCodeAt(0));
  const cipher=Uint8Array.from(atob(obj.ct),c=>c.charCodeAt(0));
  if(iv.length!==12||cipher.length>3000)return;
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(topic)},roomKey,cipher);
  const m=JSON.parse(dec.decode(plain));if(!m||typeof m.text!=='string'||typeof m.name!=='string'||m.text.length>600)return;
  seen.add(obj.id);if(seen.size>300)seen.clear();
  bubble(m.text,false,m.name.slice(0,30)||'Diğer telefon');
 }catch{ /* invalid encrypted payload; ignore */ }
}
async function send(){
 const text=el('draft').value.trim();
 if(!text||!subscribed||!socket||socket.readyState!==1){state('Mesaj gönderilemedi · sunucuya bağlı değilsiniz.');return;}
 const name=(el('roomName').value.trim()||'Misafir').slice(0,30);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=enc.encode(JSON.stringify({name,text}));
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(topic)},roomKey,data));
 const envelope=JSON.stringify({v:1,id:base64url(crypto.getRandomValues(new Uint8Array(12))),from:senderId,iv:btoa(String.fromCharCode(...iv)),ct:btoa(String.fromCharCode(...ciphertext))});
 if(envelope.length>3000){state('Mesaj fazla uzun.');return;}
 try{socket.send(publishPacket(envelope));bubble(text,true,name+' · gönderme denendi');el('draft').value='';}
 catch{state('Mesaj gönderme başarısız, yeniden deneyin.');}
}
function selectInvite(){const f=el('invite');f.removeAttribute('readonly');f.focus();f.select();f.setSelectionRange(0,f.value.length);f.setAttribute('readonly','readonly');}
async function copyInvite(){
 try{await navigator.clipboard.writeText(el('invite').value);state('Davet bağlantısı kopyalandı. Yalnızca Işıl ile özel olarak paylaşın.');}
 catch{selectInvite();state('Bağlantı seçildi, uzun basıp Kopyala deyin.');}
}
el('createRoom').addEventListener('click',()=>{const k=crypto.getRandomValues(new Uint8Array(32));enter(base64url(k)).catch(e=>state('Oda açılamadı: '+e.message));});
el('copyInvite').addEventListener('click',copyInvite);
el('selectInvite').addEventListener('click',selectInvite);
el('shareInvite').addEventListener('click',async()=>{
 const url=el('invite').value;
 if(navigator.share){try{await navigator.share({text:url});return;}catch(e){if(e&&e.name==='AbortError')return;}}
 await copyInvite();
});
el('exitRoom').addEventListener('click',leave);
el('send').addEventListener('click',()=>send().catch(e=>state('Şifreleme/gönderme hatası: '+e.message)));
window.addEventListener('load',()=>{
 const match=location.hash.match(/^#room=([A-Za-z0-9_-]{43})$/);
 if(match)enter(match[1]).catch(e=>state('Davet bağlantısı açılamadı: '+e.message));
});
