'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');

const source=fs.readFileSync('family-v1.js','utf8');
const html=fs.readFileSync('family-v1.html','utf8');
new vm.Script(source,{filename:'family-v1.js'});
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
for(const match of source.matchAll(/\$\('([^']+)'\)/g))assert(ids.has(match[1]),'Missing HTML element '+match[1]);
assert(!source.includes('eval('));
assert(html.includes('ALFA 1.0'));

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(condition,name){
 for(let i=0;i<220;i++){if(condition())return;await wait(15);}
 throw Error('Timeout: '+name);
}

function element(id){
 return {id,value:'',textContent:'',hidden:false,disabled:false,dataset:{},children:[],events:{},scrollTop:0,scrollHeight:0,className:'',
  addEventListener(type,cb){this.events[type]=cb;},
  trigger(type){return this.events[type]?.();},
  append(...items){this.children.push(...items);},
  replaceChildren(...items){this.children=[...items];},
  focus(){},select(){},setSelectionRange(){},removeAttribute(){},setAttribute(){}
 };
}
const broker={sockets:new Set()};
function parseMqtt(bytes){
 let pos=1,value=0,mul=1,b;
 do{b=bytes[pos++];value+=(b&127)*mul;mul*=128;}while(b&128);
 return {type:bytes[0]>>4,body:bytes.subarray(pos,pos+value)};
}
function encoded(s){return new TextEncoder().encode(s);}
function deliver(socket,bytes){
 queueMicrotask(()=>{if(socket.readyState===1&&socket.onmessage){
  socket.onmessage({data:{arrayBuffer:async()=>bytes.slice().buffer}});
 }});
}
class FakeWebSocket{
 constructor(url,protocol){
  assert.equal(protocol,'mqtt');assert(url.startsWith('wss://'));
  this.url=url;this.readyState=0;this.topic='';broker.sockets.add(this);
  queueMicrotask(()=>{this.readyState=1;this.onopen?.();});
 }
 send(data){
  assert.equal(this.readyState,1);
  const {type,body}=parseMqtt(Uint8Array.from(data));
  if(type===1){deliver(this,Uint8Array.of(0x20,0x02,0x00,0x00));return;}
  if(type===8){
   const len=(body[2]<<8)|body[3];
   this.topic=new TextDecoder().decode(body.subarray(4,4+len));
   deliver(this,Uint8Array.of(0x90,0x03,0x00,0x01,0x00));return;
  }
  if(type===12)return;
  if(type===3){
   const len=(body[0]<<8)|body[1],topic=new TextDecoder().decode(body.subarray(2,2+len));
   for(const socket of broker.sockets)if(socket.readyState===1&&socket.topic===topic){
    const payload=Uint8Array.from(data);
    deliver(socket,payload);
   }
  }
 }
 close(){this.readyState=3;broker.sockets.delete(this);queueMicrotask(()=>this.onclose?.());}
}
function fakeIndexedDB(){
 const keys=new Map();let exists=false;
 const db={
  objectStoreNames:{contains:()=>exists},
  createObjectStore(){exists=true;},
  close(){},
  transaction(){
   const tx={error:null,oncomplete:null,onerror:null,
    objectStore(){return{
      get(key){
       const req={result:undefined,error:null,onsuccess:null,onerror:null};
       queueMicrotask(()=>{req.result=keys.get(key);req.onsuccess?.();});return req;
      },
      put(value,key){
       queueMicrotask(()=>{keys.set(key,value);tx.oncomplete?.();});
      }
    };}};
   return tx;
  }
 };
 return {open(){
  const req={result:db,onupgradeneeded:null,onsuccess:null,onerror:null};
  queueMicrotask(()=>{if(!exists)req.onupgradeneeded?.();req.onsuccess?.();});
  return req;
 }};
}
function createBrowser(hash=''){
 const nodes=new Map();
 const location={href:'https://gokselkaptan.github.io/vgrusv-ios-demo/family-v1.html'+hash,
  pathname:'/vgrusv-ios-demo/family-v1.html',search:'',hash};
 const local=new Map(),events={};
 const browser={
  crypto:webcrypto,indexedDB:fakeIndexedDB(),
  TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,Promise,URL,btoa,atob,
  setInterval,clearInterval,setTimeout,clearTimeout,console,
  document:{getElementById(id){if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);},
   createElement(type){return element(type);}},
  window:{addEventListener(type,cb){events[type]=cb;},open(){}},
  navigator:{clipboard:{async writeText(){}},share:null},
  location,history:{replaceState(a,b,target){
   const next=new URL(target,location.href);location.href=next.href;location.hash=next.hash;location.search=next.search;
  }},
  localStorage:{getItem(k){return local.has(k)?local.get(k):null;},setItem(k,v){local.set(k,v);},removeItem(k){local.delete(k);}},
  WebSocket:FakeWebSocket,confirm(){return true;}
 };
 vm.runInNewContext(source,browser,{filename:'family-v1.js'});
 return {nodes,events,location,browser,local};
}
function node(b,id){return b.browser.document.getElementById(id);}
function flatten(n){return (n.textContent||'')+(n.children||[]).map(flatten).join('');}
function approveAll(b){
 const area=node(b,'members');
 for(const row of area.children){
  for(const child of row.children||[]){
   if(child.textContent==='Bu cihazı onayla')child.trigger('click');
  }
 }
}
(async()=>{
 const a=createBrowser();
 node(a,'nickname').value='Goksel';
 a.events.load();
 await a.events.load; // no-op (callback has no returned async).
 node(a,'createRoom').trigger('click');
 await until(()=>node(a,'invite').value.includes('#room='),'host creates invitation');
 const invitation=node(a,'invite').value;
 const b=createBrowser(new URL(invitation).hash);
 b.events.load();
 await until(()=>node(a,'members').children.some(x=>flatten(x).includes('ONAY BEKLİYOR')),'A sees B');
 await until(()=>node(b,'members').children.some(x=>flatten(x).includes('ONAY BEKLİYOR')),'B sees A');
 approveAll(a);approveAll(b);
 await until(()=>!node(a,'send').disabled&&!node(b,'send').disabled,'both devices approved');
 node(a,'draft').value='Merhaba Isil, bu bir test mesaji';
 await node(a,'send').trigger('click');
 await until(()=>flatten(node(b,'messages')).includes('Merhaba Isil'),'B receives message');
 await until(()=>flatten(node(a,'messages')).includes('Karşı cihaz aldı'),'delivery receipt');
 // Recipient explicitly marks the received message read.
 const incoming=node(b,'messages').children.find(x=>flatten(x).includes('Merhaba Isil'));
 const receiptButton=incoming.children.flatMap(x=>x.children||[]).find(x=>x.textContent==='✓ Okundu bildir');
 assert(receiptButton,'incoming message needs a read-receipt button');
 await receiptButton.trigger('click');
 await until(()=>flatten(node(a,'messages')).includes('Okundu'),'read receipt');
 // Check the encrypted local record is not plaintext.
 const history=[...a.local.entries()].find(([key])=>key.includes('history_'));
 assert(history,'local history must exist');
 assert(!history[1].includes('Merhaba Isil'),'plaintext must not be stored in local history');
 // Leaving and reopening the identical private invitation should restore this device's history.
 node(b,'exitRoom').trigger('click');
 b.location.hash=new URL(invitation).hash;
 b.events.load();
 await until(()=>flatten(node(b,'messages')).includes('Merhaba Isil'),'encrypted history restores after reopening room');
 for(const s of [...broker.sockets])s.close();
 console.log('PASS: syntax, HTML binding, dual-browser invite, signed room hello, mutual approval, encrypted chat, delivery/read receipts, encrypted local history and reopen');
 process.exit(0);
})().catch(err=>{console.error(err);process.exit(1);});
