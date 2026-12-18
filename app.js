'use strict';
// Browser-only experimental WebRTC data channel. No signaling server or credentials.
const byId=id=>document.getElementById(id);
const messages=byId('messages'),draft=byId('draft'),panel=byId('verdiPanel');
let peer=null,channel=null,role=null,connectTimer=null;
const EMOJI=['🚀','🐬','🌈','🦋','🍀','🐳','🌻','⭐','🐢','🍋','🎈','🪐','🐙','🌙','🦊','🍎'];
function emojiFor(value){
 let hash=2166136261;
 for(let i=0;i<value.length;i++){hash=Math.imul(hash^value.charCodeAt(i),16777619)>>>0;}
 return Array.from({length:4},()=>{const v=EMOJI[hash&15];hash=(hash>>>4)^(Math.imul(hash,2654435761)>>>0);return v;}).join(' ');
}
function createShareLink(type,longCode){return location.origin+location.pathname+'#fc='+type+'.'+longCode;}
function fillOutgoing(type,description){
 const longCode=byId('outgoingCode').value;
 const url=createShareLink(type,longCode);
 byId('outgoingLink').value=url;
 byId('emojiBadge').textContent=emojiFor(longCode)+' · '+description;
 updateShareReadiness();
}
function updateShareReadiness(){
 const url=byId('outgoingLink').value;
 const ready=url.startsWith(location.origin+location.pathname+'#fc=');
 for(const id of ['copyLink','shareLink','selectLink'])byId(id).disabled=!ready;
 byId('shareHelp').textContent=ready
 ? '✅ '+(role==='guest'?'Yanıt':'Davet')+' bağlantısı hazır. Kopyala veya Paylaş ile karşı telefona iletin. iPhone paylaşım menüsü açılmazsa Metni seç düğmesini kullanın.'
 : "Bağlantı henüz hazır değil. İlk telefonda Davet oluşturun; iPhone'da gelen daveti açın. Yanıt oluşmadan Paylaş düğmesi kullanılamaz.";
}
function selectOutgoing(){
 const field=byId('outgoingLink');if(!field.value){status('Paylaşılacak bağlantı henüz üretilmedi.');return;}
 field.removeAttribute('readonly');field.focus();field.select();field.setSelectionRange(0,field.value.length);field.setAttribute('readonly','readonly');
 byId('shareHelp').textContent='Bağlantı seçildi. iPhone üzerinde Kopyala seçeneğini kullanarak özel WhatsApp mesajına yapıştırın.';
}
function extractCode(input){
 const text=input.trim();
 const match=text.match(/(?:#fc=|^fc=)(offer|answer)\.([A-Za-z0-9+/=]+)/);
 if(match)return {kind:match[1],code:match[2]};
 if(/^eyJ[A-Za-z0-9+/=\s]+$/.test(text))return {kind:null,code:text};
 throw Error('Geçerli Family Connect bağlantısı veya eski uzun kod bulunamadı.');
}
const STUN_SERVERS=[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}];
function status(message){byId('connectionStatus').textContent=message;updateDiagnostics();}
function updateDiagnostics(){
 const el=byId('diagnosticText');if(!el)return;
 if(!peer){el.textContent='Oturum başlatılmadı. Davet oluşturun veya daveti açın.';return;}
 const sdp=[peer.localDescription&&peer.localDescription.sdp,peer.remoteDescription&&peer.remoteDescription.sdp].filter(Boolean);
 const local=peer.localDescription&&peer.localDescription.sdp||'';
 const remote=peer.remoteDescription&&peer.remoteDescription.sdp||'';
 const count=(v,type)=>(v.match(new RegExp(' typ '+type+'(?:\\s|$)','g'))||[]).length;
 const items=['Rol: '+(role==='host'?'Davet gönderen':'Davet alan'),'Sinyal: '+peer.signalingState,'ICE: '+peer.iceConnectionState,'Ağ: '+peer.connectionState,'Veri kanalı: '+(channel?channel.readyState:'henüz yok'),'Yerel aday: '+count(local,'host')+' yerel / '+count(local,'srflx')+' genel IP','Karşıdan aday: '+count(remote,'host')+' yerel / '+count(remote,'srflx')+' genel IP','Ekran: '+(document.hidden?'arka planda':'ön planda')];
 el.textContent=items.join(' · ');
}

function connected(){return channel&&channel.readyState==='open';}
function message(text,own,subtitle){
 const item=document.createElement('div');item.className='bubble '+(own?'own':'incoming');
 const sender=document.createElement('span');sender.className='sender';sender.textContent=own?'Siz':'Diğer telefon';
 const body=document.createElement('span');body.textContent=text;
 const label=document.createElement('small');label.textContent=subtitle;
 item.append(sender,body,label);messages.append(item);messages.scrollTop=messages.scrollHeight;
}
function resetPeer(){
 if(connectTimer){clearTimeout(connectTimer);connectTimer=null;}
 if(channel){try{channel.close();}catch{}}
 if(peer){try{peer.close();}catch{}}
 peer=null;channel=null;role=null;
 byId('outgoingCode').value='';byId('incomingCode').value='';byId('outgoingLink').value='';byId('emojiBadge').textContent='🔐 Emoji işareti hazırlanmadı';updateShareReadiness();
 byId('onlineIndicator').textContent='○';status('Bağlantı yok · yalnızca yerel taslak');
}
function attachChannel(ch){
 channel=ch;
 channel.onopen=()=>{status('Bağlandı · iki telefon arasında canlı mesajlaşma açık');byId('onlineIndicator').textContent='●';};
 channel.onclose=()=>{status('Bağlantı kapandı · tekrar eşleştirin');byId('onlineIndicator').textContent='○';};
 channel.onerror=()=>status('Veri kanalı hatası · tekrar eşleştirin');
 updateDiagnostics();
 channel.onmessage=event=>{if(typeof event.data==='string'&&event.data.length<=2000)message(event.data,false,'WebRTC üzerinden alındı');};
}
function createPeer(){
 if(!('RTCPeerConnection' in window))throw Error('Bu tarayıcı WebRTC desteklemiyor.');
 // Free public STUN helps peers discover public-facing candidates, no TURN relay.
 peer=new RTCPeerConnection({iceServers:STUN_SERVERS});
 peer.onconnectionstatechange=()=>{
  if(!peer)return;
  if(peer.connectionState==='connected'&&connectTimer){clearTimeout(connectTimer);connectTimer=null;}
  if(peer.connectionState==='failed')status('Bağlantı başarısız: Ağınız TURN aktarımı gerektiriyor olabilir; bu ücretsiz sürümde TURN yok.');
  if(peer.connectionState==='disconnected')status('Bağlantı kesildi. İki telefonda yeniden eşleştirme yapın.');
  updateDiagnostics();
 };
 peer.oniceconnectionstatechange=()=>{
  if(peer&&peer.iceConnectionState==='failed')status('Doğrudan bağlantı kurulamadı. NAT/güvenlik duvarı veya operatör kısıtlaması olabilir. TURN kullanılmıyor.');
  updateDiagnostics();
 };
 peer.ondatachannel=event=>attachChannel(event.channel);
 peer.onsignalingstatechange=updateDiagnostics;
 peer.onicegatheringstatechange=updateDiagnostics;
 updateDiagnostics();
}
async function gather(){
 const pc=peer;
 if(!pc)throw Error('Önce bağlantı başlatın.');
 if(pc.iceGatheringState==='complete')return;
 await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',check);reject(Error('Ağ adayları 25 saniyede tamamlanamadı. Tekrar deneyin.'));},25000);
  const check=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timeout);pc.removeEventListener('icegatheringstatechange',check);resolve();}};
  pc.addEventListener('icegatheringstatechange',check);check();
 });
}
function code(obj){return btoa(JSON.stringify(obj));}
function startConnectionTimer(){
 if(connectTimer)clearTimeout(connectTimer);
 connectTimer=setTimeout(()=>{if(peer&&!connected())status('Bağlantı kurulamadı: ICE '+peer.iceConnectionState+'. STUN tek başına yeterli olmayabilir; TURN aktarımı tanımlı değil.');},35000);
}
function decode(s){
 let obj;try{obj=JSON.parse(atob(s.trim().replace(/\s/g,'')));}catch{throw Error('Kod çözülemedi. Tamamını kopyaladığınızdan emin olun.');}
 if(!obj||!['offer','answer'].includes(obj.type)||typeof obj.sdp!=='string'||obj.sdp.length>30000||!obj.sdp.startsWith('v=0'))throw Error('Eşleştirme kodu geçersiz.');
 return {type:obj.type,sdp:obj.sdp};
}
async function host(){
 resetPeer();role='host';createPeer();
 attachChannel(peer.createDataChannel('family-connect',{ordered:true}));
 await peer.setLocalDescription(await peer.createOffer());status('İnternet bağlantı adayları (STUN) hazırlanıyor...');
 await gather();byId('outgoingCode').value=code(peer.localDescription);fillOutgoing('offer','Davet');
 status('Davet hazır. Emoji işaretli bağlantıyı paylaşın. Yanıt bağlantısını daha sonra bu açık sekmede Gelen kodu uygula alanına yapıştırın.');
}
function guest(){resetPeer();role='guest';createPeer();status('A telefonunun davet kodunu aşağıya yapıştırıp Gelen kodu uygula deyin.');}
async function applyCode(){
 if(!peer)throw Error('Önce Davet oluştur veya Davete katıl seçin.');
 const parsed=extractCode(byId('incomingCode').value);
 if(parsed.kind&&((role==='host'&&parsed.kind!=='answer')||(role==='guest'&&parsed.kind!=='offer')))throw Error('Bu bağlantı yanlış aşamaya ait. Davet ve yanıt bağlantılarını karıştırmayın.');
 const remote=decode(parsed.code);
 if(role==='host'){
  if(remote.type!=='answer'||peer.signalingState!=='have-local-offer')throw Error('Bu aşamada yalnızca karşı telefonun yanıt kodu kabul edilir.');
  await peer.setRemoteDescription(remote);status('Yanıt uygulandı · farklı ağlar arasında doğrudan bağlantı deneniyor...');startConnectionTimer();
 }else if(role==='guest'){
  if(remote.type!=='offer'||peer.signalingState!=='stable')throw Error('Bu aşamada bir davet kodu gerekir.');
  await peer.setRemoteDescription(remote);
  await peer.setLocalDescription(await peer.createAnswer());status('Yanıt hazırlanıyor...');
  await gather();byId('outgoingCode').value=code(peer.localDescription);fillOutgoing('answer','Yanıt');
  status('Yanıt hazır. Emoji işaretli YANIT bağlantısını ilk telefona gönderin. İlk telefon açık oturumda bağlantıyı yapıştırıp Gelen kodu uygula demeli.');startConnectionTimer();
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
byId('diagnoseButton').addEventListener('click',updateDiagnostics);
document.addEventListener('visibilitychange',updateDiagnostics);
byId('pasteReply').addEventListener('click',async()=>{
 try{
  if(!navigator.clipboard||!navigator.clipboard.readText)throw Error('Pano okuma izni yok');
  const value=await navigator.clipboard.readText();
  if(!value||value.length>50000)throw Error('Geçerli kısa bir eşleştirme kodu bulunamadı');
  extractCode(value);
  byId('incomingCode').value=value;
  status('Yanıt bağlantısı panodan alındı. Şimdi Gelen kodu uygula düğmesine basın.');
 }catch(e){status('Pano otomatik okunamadı. WhatsApp\'tan gelen yanıtı elle kopyalayıp alana yapıştırın.');}
});
byId('refreshPage').addEventListener('click',async()=>{
 if(peer&&peer.signalingState!=='closed'&&role){
  const confirmed=window.confirm('Sayfayı yenilemek mevcut eşleştirmeyi sıfırlar. Yenilemek istiyor musunuz?');
  if(!confirmed)return;
 }
 status('Yeni sürüm kontrol ediliyor...');
 try{
  if('serviceWorker' in navigator){const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update();}
 }catch{}
 const url=new URL(location.href);
 url.searchParams.set('v','0.8');
 location.assign(url.href);
});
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
async function shareOutgoing(){
 const url=byId('outgoingLink').value;
 if(!url){byId('shareHelp').textContent='Önce gelen daveti açıp yanıtın hazırlanmasını bekleyin.';status('Paylaşılacak bağlantı hazır değil.');return;}
 // Use plain text in the native share sheet; some iOS integrations reject long URLs as URL objects.
 if(typeof navigator.share==='function'){
  try{
   await navigator.share({text:url});
   byId('shareHelp').textContent='Paylaşım ekranı açıldı. Kod bağlantısını doğru kişiye gönderin.';
   return;
  }catch(e){
   if(e&&e.name==='AbortError'){byId('shareHelp').textContent='Paylaşım iptal edildi. Kopyala veya Metni seç ile deneyebilirsiniz.';return;}
   byId('shareHelp').textContent='Safari paylaşımı açılamadı. Kopyala veya Metni seç düğmesini deneyin.';
  }
 }else{
  byId('shareHelp').textContent='Bu tarayıcı paylaşım menüsünü desteklemiyor. Kopyala veya Metni seç ile gönderin.';
 }
 try{await navigator.clipboard.writeText(url);byId('shareHelp').textContent='✅ Bağlantı panoya kopyalandı. WhatsApp mesajına yapıştırın.';}
 catch{selectOutgoing();}
}
byId('copyLink').addEventListener('click',async()=>{
 const url=byId('outgoingLink').value;
 if(!url){byId('shareHelp').textContent='Henüz bağlantı üretilmedi.';return;}
 try{
  if(!navigator.clipboard||!navigator.clipboard.writeText)throw Error('Panoya kopyalama desteklenmiyor');
  await navigator.clipboard.writeText(url);
  byId('shareHelp').textContent='✅ Bağlantı kopyalandı. WhatsApp mesajına yapıştırın.';
 }catch{selectOutgoing();}
});
byId('selectLink').addEventListener('click',selectOutgoing);
byId('shareLink').addEventListener('click',shareOutgoing);
async function importInvitationFromUrl(){
 const raw=location.hash;
 if(!raw.startsWith('#fc='))return;
 // Strip fragment immediately so copying browser URL does not accidentally expose pairing details.
 history.replaceState(null,'',location.pathname+location.search);
 const parsed=extractCode(raw);
 if(parsed.kind!=='offer'){status('Bu bir YANIT bağlantısı. İlk daveti oluşturan açık sekmeye dönüp Gelen kodu uygula alanına yapıştırın.');return;}
 guest();byId('incomingCode').value=parsed.code;
 await applyCode();status('Davet açıldı ve uygulandı. Oluşan YANIT bağlantısını ilk telefona geri paylaşın.');
}
window.addEventListener('load',()=>{updateShareReadiness();run(byId('applyCode'),importInvitationFromUrl);});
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
// Keep peer alive through transient pagehide when opening share apps; mobile OS can still suspend it.
if('serviceWorker' in navigator&&location.protocol==='https:'){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}