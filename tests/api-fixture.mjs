import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {api} from '../backend/worker.mjs';
// Data of earlier guests stays in D1, so tests can still create it with guests:true.
export function setup({guests=false}={}){
 const sql=new DatabaseSync(':memory:'),dir=new URL('../backend/migrations/',import.meta.url);
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
 const DB={prepare(q){return{bind(...args){return{first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>q.startsWith("WITH")?{results:sql.prepare(q).all(...args)}:{meta:sql.prepare(q).run(...args)}}}}},batch(s){return Promise.all(s.map(x=>x.run()))}};
 const call=(path,method='GET',cookie='',body,headers={})=>api(new Request('https://quiz.test/api/'+path,{method,headers:{Origin:'https://quiz.test','Content-Type':'application/json',Cookie:cookie,'User-Agent':'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',...headers},body:body===undefined?undefined:JSON.stringify(body)}),{DB,GOOGLE_CLIENT_ID:'test',ADMIN_EMAIL:'admin@gmail.com',...(guests?{ALLOW_GUESTS:'1'}:{})},async token=>({sub:token,email:token+'@gmail.com',email_verified:true}));
 const login=async id=>(await call('session','POST','',undefined,{Authorization:'Bearer '+id})).headers.get('set-cookie').split(';')[0];
 const visit=async(cookie='')=>{const r=await call('visit','POST',cookie,{});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
 return{sql,DB,call,login,visit};
}
