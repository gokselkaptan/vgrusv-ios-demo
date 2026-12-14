'use strict';
// Browser-only experimental WebRTC data channel. No signaling server or credentials.
const byId=id=>document.getElementById(id);
const messages=byId('messages'),draft=byId('draft'),panel=byId('verdiPanel');
let peer=null,channel=null,role=null;
function status(message){byId('connectionStatus').textContent=message;}
function connected(){return channel&&channel.readyState==='open';}
function message(text,own,subtitle){
 const item=document.createElement('div');item.className='bubble '+(own?'own':'incoming');
 const sender=document.createElement('span');sender.className='sender';sender.textContent=own?'Siz':'Diğer telefon';
 const body=document.createElement('span');body.textContent=text;
 const label=document.createElement('small');label.textContent=subtitle;
 item.append(sender,body,label);messages.append(item);messages.scrollTop=messages.scrollHeight;
}
function resetPeer(){
 if(channel){try{channel.close();}catch{}}
 if(peer){try{peer.close();}catch{}}
 peer=null;channel=null;role=null;
 byId('outgoingCode').value='';byId('incomingCode').value='';
 byId('onlineIndicator').textContent='○';status('Bağlantı yok · yalnızca yerel taslak');
}
function attachChannel(ch){
 channel=ch;
 channel.onopen=()=>{status('Bağlandı · iki telefon arasında canlı mesajlaşma açık');byId('onlineIndicator').textContent='●';};
 channel.onclose=()=>{status('Bağlantı kapandı · tekrar eşleştirin');byId('onlineIndicator').textContent='○';};
 channel.onerror=()=>status('Veri kanalı hatası · tekrar eşleştirin');
 channel.onmessage=event=>{if(typeof event.data==='string'&&event.data.length<=2000)message(event.data,false,'WebRTC üzerinden alındı');};
}
function createPeer(){
 if(!('RTCPeerConnection' in window))throw Error('Bu tarayıcı WebRTC desteklemiyor.');
 // No STUN/TURN: local-network ICE only; neither a server nor a paid relay is used.
 peer=new RTCPeerConnection({iceServers:[]});
 peer.onconnectionstatechange=()=>{
  if(!peer)return;
  if(peer.connectionState==='failed'||peer.connectionState==='disconnected')status('Bağlantı kesildi. Aynı Wi-Fi ağını kontrol edin.');
 };
 peer.oniceconnectionstatechange=()=>{
  if(peer&&peer.iceConnectionState==='failed')status('Eşleştirme başarısız · yerel ağ cihazları birbirini göremiyor olabilir.');
 };
 peer.ondatachannel=event=>attachChannel(event.channel);
}
async function gather(){
 const pc=peer;
 if(!pc)throw Error('Önce bağlantı başlatın.');
 if(pc.iceGatheringState==='complete')return;
 await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',check);reject(Error('Yerel ağ adresleri alınamadı. Tekrar deneyin.'));},15000);
  const check=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timeout);pc.removeEventListener('icegatheringstatechange',check);resolve();}};
  pc.addEventListener('icegatheringstatechange',check);check();
 });
}
function code(obj){return btoa(JSON.stringify(obj));}
function decode(s){
 let obj;try{obj=JSON.parse(atob(s.trim().replace(/\s/g,'')));}catch{throw Error('Kod çözülemedi. Tamamını kopyaladığınızdan emin olun.');}
 if(!obj||!['offer','answer'].includes(obj.type)||typeof obj.sdp!=='string'||obj.sdp.length>30000||!obj.sdp.startsWith('v=0'))throw Error('Eşleştirme kodu geçersiz.');
 return {type:obj.type,sdp:obj.sdp};
}
async function host(){
 resetPeer();role='host';createPeer();
 attachChannel(peer.createDataChannel('family-connect',{ordered:true}));
 await peer.setLocalDescription(await peer.createOffer());status('Yerel ağ bağlantı bilgisi hazırlanıyor...');
 await gather();byId('outgoingCode').value=code(peer.localDescription);
 status('Davet hazır. Kodu diğer telefona gönderin, sonra gelen yanıtı aşağıya yapıştırın.');
}
function guest(){resetPeer();role='guest';createPeer();status('A telefonunun davet kodunu aşağıya yapıştırıp Gelen kodu uygula deyin.');}
async function applyCode(){
 if(!peer)throw Error('Önce Davet oluştur veya Davete katıl seçin.');
 const remote=decode(byId('incomingCode').value);
 if(role==='host'){
  if(remote.type!=='answer'||peer.signalingState!=='have-local-offer')throw Error('Bu aşamada yalnızca karşı telefonun yanıt kodu kabul edilir.');
  await peer.setRemoteDescription(remote);status('Yanıt uygulandı · yerel ağda bağlantı aranıyor...');
 }else if(role==='guest'){
  if(remote.type!=='offer'||peer.signalingState!=='stable')throw Error('Bu aşamada bir davet kodu gerekir.');
  await peer.setRemoteDescription(remote);
  await peer.setLocalDescription(await peer.createAnswer());status('Yanıt hazırlanıyor...');
  await gather();byId('outgoingCode').value=code(peer.localDescription);
  status('Yanıt hazır. Kodu daveti oluşturan telefona geri gönderin.');
 }
}
async function run(button,fn){
 button.disabled=true;
 try{await fn();}catch(err){status('Hata: '+(err&&err.message?err.message:String(err)));}
 finally{button.disabled=false;}
}
function setTab(kind){
 const chat=kind==='chat';
 byId('chatView').hidden=!chat;byId('installView').hidden=chat;
 byId('chatTab').classList.toggle('active',chat);byId('installTab').classList.toggle('active',!chat);
 byId('chatTab').setAttribute('aria-selected',String(chat));byId('installTab').setAttribute('aria-selected',String(!chat));
}
byId('chatTab').addEventListener('click',()=>setTab('chat'));
byId('installTab').addEventListener('click',()=>setTab('install'));
byId('hostButton').addEventListener('click',()=>run(byId('hostButton'),host));
byId('guestButton').addEventListener('click',()=>run(byId('guestButton'),guest));
byId('applyCode').addEventListener('click',()=>run(byId('applyCode'),applyCode));
byId('disconnectButton').addEventListener('click',resetPeer);
byId('copyCode').addEventListener('click',async()=>{
 const value=byId('outgoingCode').value;if(!value){status('Önce kod oluşturun.');return;}
 try{await navigator.clipboard.writeText(value);status('Kod kopyalandı. Güvendiğiniz kanaldan karşı telefona gönderin.');}
 catch{byId('outgoingCode').focus();byId('outgoingCode').select();status('Otomatik kopyalama olmadı. Kodu seçip elle kopyalayın.');}
});
byId('shareCode').addEventListener('click',async()=>{
 const value=byId('outgoingCode').value;
 if(!value){status('Önce davet veya yanıt kodunu oluşturun.');return;}
 if(navigator.share){
  try{await navigator.share({title:'Family Connect eşleştirme kodu',text:value});status('Kod paylaşımı açıldı. Karşı telefonda kodu uygulatın.');}
  catch(err){if(err&&err.name!=='AbortError')status('Paylaşım açılamadı. Kodu kopyala düğmesini deneyin.');}
 }else{
  try{await navigator.clipboard.writeText(value);status('Paylaşım menüsü yok; kod panoya kopyalandı.');}
  catch{byId('outgoingCode').focus();byId('outgoingCode').select();status('Kod seçildi, elle kopyalayıp paylaşın.');}
 }
});
byId('verdiButton').addEventListener('click',()=>{
 panel.hidden=!panel.hidden;byId('verdiButton').setAttribute('aria-expanded',String(!panel.hidden));
});
byId('sendButton').addEventListener('click',()=>{
 const text=draft.value.trim();if(!text)return;
 if(!connected()){status('Mesaj gönderilmedi. Önce iki telefonu eşleştirin.');return;}
 try{channel.send(text);message(text,true,'WebRTC üzerinden gönderildi · teslim onayı yok');draft.value='';}
 catch{status('Mesaj gönderilemedi. Bağlantıyı yeniden kurun.');}
});
byId('previewButton').addEventListener('click',()=>{
 const lang=byId('target').selectedOptions[0].textContent;
 byId('preview').textContent=draft.value.trim()
 ? 'Hedef dil: '+lang+'. VERDİ otomatik çeviri servisi bu demoda bağlı değil. Metniniz değiştirilmedi veya gönderilmedi.'
 : 'Önce bir mesaj yazın. Bu demoda otomatik çeviri henüz mevcut değil.';
});
window.addEventListener('pagehide',()=>{if(peer)peer.close();});
if('serviceWorker' in navigator&&location.protocol==='https:'){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}