import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './api-fixture.mjs';
import {setOffline} from '../offline.js';

test('without a valid session every API except sign-in answers 401 and writes nothing',async t=>{
 const {call,login,sql}=setup();t.after(()=>sql.close());
 const member=await login('member'),device='__Host-quiz-device='+crypto.randomUUID();
 const paths=[['session','GET'],['backup','GET'],['backup','PUT',{}],['leaderboard','GET'],['leaderboard?presence=x','GET'],
   ['visit','POST',{}],['visitor-progress','POST',{modifiedAt:Date.now(),stats:{}}],['chat','GET'],['chat','POST',{body:'A'}],
   ['friends','GET'],['game/wallet','GET'],['messages','GET'],['reports','POST',{}],['profile','PUT',{}],['admin/users','GET']];
 const refused=async cookie=>{
   for(const [path,method,body] of paths){
     const r=await call(path,method,cookie,body,{'X-Chat-Viewer':'guest'});
     assert.equal(r.status,401,method+' '+path);assert.ok((await r.json()).error);
   }
 };
 for(const cookie of ['',device,'__Host-quiz-session='+'a'.repeat(64)])await refused(cookie);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM visitor_devices').get().n,0);
 assert.equal((await call('config')).status,200);
 for(const [path,method,body] of [['session','GET'],['backup','GET'],['leaderboard','GET'],['visit','POST',{}]])assert.equal((await call(path,method,member,body)).status,200);
 assert.equal((await call('chat','GET',member,undefined,{'X-Chat-Viewer':'u:member'})).status,200);
 sql.exec('UPDATE sessions SET expires_at=0');
 await refused(member);
});

// Run the real client against a small page and a scripted server.
let copy=0;
async function open(t,{stored={},owner,server,destination}){
 const element=(extra={})=>({hidden:true,isConnected:false,innerHTML:'',textContent:'',toggleAttribute(){},replaceChildren(){},querySelector:()=>({}),querySelectorAll:()=>[],...extra});
 const nodes={'login-gate':element({hidden:false}),app:element({inert:true}),'login-content':element({isConnected:true,querySelector:()=>null})};
 const storage=new Map(Object.entries(stored)),root=new Set(['data-locked']),opened=[];
 const globals={
   window:new EventTarget(),scrollTo(){},navigator:{onLine:true},setInterval:()=>0,
   localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
   document:Object.assign(new EventTarget(),{hidden:false,querySelector:()=>element(),
     getElementById:id=>nodes[id]??=element(),
     documentElement:{toggleAttribute:(name,on)=>on?root.add(name):root.delete(name)}})
 };
 for(const [name,value] of Object.entries(globals)){
   const before=Object.getOwnPropertyDescriptor(globalThis,name);
   Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
   t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else delete globalThis[name];});
 }
 window.addEventListener('quiz-access',()=>opened.push(nodes['login-gate'].hidden?'open':'locked'));
 t.mock.method(globalThis,'fetch',async(path,options={})=>server(path.slice(5),options.method||'GET'));
 const cloud=await import('../cloud.js?copy='+(++copy));
 await cloud.init({destination,snapshot:()=>({stats:{},hist:[]}),edits:()=>({owner,pending:[],stars:{}}),acknowledge(){},restore(){}});
 const notice=()=>/id="login-notice".*?<b>(.*?)<\/b><p>(.*?)<\/p>/s.exec(nodes['login-content'].innerHTML)?.slice(1);
 return {cloud,nodes,opened,storage,notice,isLocked:()=>!nodes['login-gate'].hidden&&nodes.app.hidden&&nodes.app.inert&&root.has('data-locked')};
}
const json=(data,status=200)=>Response.json(data,{status});
const config=()=>json({enabled:true,clientId:'x',serverTime:Date.now()});
const signedOutServer=path=>path==='config'?config():json({error:'Hãy đăng nhập'},401);
const memberServer=(path,method)=>path==='config'?config():path==='session'?json({userId:'m',avatar:'default'}):
 path==='backup'&&method==='GET'?json({userId:'m',avatar:'default',revision:1,modifiedAt:1,data:{stats:{},hist:[]}}):json({ok:true});
const mark='quiz-signed-in-v1';

test('a guest stays at the login screen and sends nothing beyond the session check',async t=>{
 const page=await open(t,{server:signedOutServer});
 assert(page.isLocked());assert.deepEqual(page.opened,[]);
 assert.deepEqual(page.notice(),['Bắt buộc đăng nhập để sử dụng','Vui lòng đăng nhập bằng tài khoản Google để vào học.']);
 const cards=await open(t,{server:signedOutServer,destination:()=>'Thẻ ghi nhớ'});
 assert.match(cards.notice()[1],/Đăng nhập xong, web mở ngay Thẻ ghi nhớ\.$/);
 fetch.mock.resetCalls();await open(t,{server:signedOutServer});
 assert.deepEqual(fetch.mock.calls.map(c=>c.arguments[0]),['/api/config','/api/session']);
});
test('a signed-in learner gets in, and an expired session locks the page again',async t=>{
 let expired=false;
 const page=await open(t,{server:(p,m)=>expired?signedOutServer(p):memberServer(p,m)});
 assert(!page.isLocked());assert.equal(page.storage.get(mark),'m');assert.equal(page.notice(),undefined);
 expired=true;
 await assert.rejects(page.cloud.apiRequest('friends'));
 assert(page.isLocked());assert.equal(page.storage.get(mark),'');
 assert.deepEqual(page.opened,['open','locked']);
 assert.equal(page.notice()[0],'Phiên đăng nhập đã hết');
});
test('a server failure locks out guests but not someone who signed in on this browser',async t=>{
 const down=()=>new Response('<html>quota</html>',{status:503});
 const locked=async options=>{const page=await open(t,{server:down,...options}),result=page.isLocked();setOffline(false);return result;};
 assert.equal(await locked({}),true);
 assert.equal(await locked({stored:{[mark]:'m'}}),false);
 assert.equal(await locked({owner:'m'}),false,'accounts from before the mark existed');
 assert.equal(await locked({owner:'m',stored:{[mark]:''}}),true,'after signing out');
});
test('emergency mode keeps members studying and guests at the login screen',async t=>{
 const emergency=()=>json({code:'EMERGENCY',error:'hết hạn mức',retryAfter:3600000},503);
 const member=await open(t,{server:path=>path==='config'?config():emergency(),stored:{[mark]:'m'}});
 assert(!member.isLocked());setOffline(false);
 const guest=await open(t,{server:path=>path==='config'?json({enabled:true,clientId:'x',serverTime:Date.now(),emergency:{retryAfter:3600000}}):emergency()});
 assert(guest.isLocked());assert.deepEqual(guest.notice(),['Bắt buộc đăng nhập để sử dụng','']);
 assert.match(guest.nodes['login-content'].innerHTML,/Web tạm hết hạn mức/);setOffline(false);
});
