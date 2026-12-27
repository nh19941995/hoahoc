import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from 'jose';
import { api, verify } from '../backend/worker.mjs';
import { progress } from '../progress.js';
function database() {
  const sql=new DatabaseSync(':memory:');for(const name of ['0001_progress.sql','0002_community.sql','0003_question_catalog.sql','0004_pvp_coins.sql','0005_duel_lobby.sql','0008_friends.sql','0010_devices.sql','0011_guest_rankings.sql','0016_subject_retention.sql'])sql.exec(readFileSync(new URL('../backend/migrations/'+name,import.meta.url),'utf8'));
  return {prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,all:async()=>({results:sql.prepare(query).all(...args)}),run:async()=>({meta:sql.prepare(query).run(...args)})}}}},batch(statements){return Promise.all(statements.map(s=>s.run()));}};
}
const data={stats:{'hoa-sinh|hs-001':{n:1,ok:1,last:1}},hist:[],star:{},sess:{mode:'Ôn tập',ids:['hoa-sinh|hs-001'],ans:{'hoa-sinh|hs-001':1},sub:false}};
test('Google token: signature, audience, issuer and expiry are enforced',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const jwk=await exportJWK(publicKey);jwk.kid='test';const jwks=createLocalJWKSet({keys:[jwk]});
  const sign=(issuer='https://accounts.google.com',aud='client',exp='1h')=>new SignJWT({}).setProtectedHeader({alg:'RS256',kid:'test'}).setSubject('u1').setIssuer(issuer).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(privateKey);
  assert.equal((await verify(await sign(),'client',jwks)).sub,'u1');
  for(const token of [await sign('bad'),await sign(undefined,'bad'),await sign(undefined,undefined,'-1h'),'fake'])await assert.rejects(verify(token,'client',jwks));
  const other=await generateKeyPair('RS256');
  const bad=await new SignJWT({}).setProtectedHeader({alg:'RS256',kid:'test'}).setSubject('u1').setIssuer('https://accounts.google.com').setAudience('client').setIssuedAt().setExpirationTime('1h').sign(other.privateKey);
  await assert.rejects(verify(bad,'client',jwks));
});
test('sessions, isolation, last-edit-wins, CSRF, validation, deletion and logout',async()=>{
  const env={DB:database(),GOOGLE_CLIENT_ID:'client'};
  const call=(path,method='GET',cookie='',body,extra={})=>api(new Request('https://quiz.test/api/'+path,{method,headers:{Origin:'https://quiz.test','Content-Type':'application/json',Cookie:cookie,...extra},body:body===undefined?undefined:JSON.stringify(body)}),env,async token=>{if(!['a','b'].includes(token))throw Error();return {sub:token,email:token+'@gmail.com'};});
  assert.equal((await call('backup')).status,401);
  assert.equal((await call('session','POST','',undefined,{Authorization:'Bearer fake'})).status,401);
  const a=await call('session','POST','',undefined,{Authorization:'Bearer a'});
  const cookie=a.headers.get('set-cookie').split(';')[0];assert.match(a.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);
  const b=(await call('session','POST','',undefined,{Authorization:'Bearer b'})).headers.get('set-cookie').split(';')[0];
  const put=(modifiedAt,value=data)=>({schema:1,revision:0,modifiedAt,data:value});
  const now=Date.now()-1000;
  assert.equal((await call('backup','PUT',cookie,put(now))).status,200);
  assert.equal((await (await call('backup','GET',b)).json()).data,null);
  assert.equal((await call('backup','PUT',cookie,put(now-100))).status,409);
  assert.equal((await call('backup','PUT',cookie,put(now))).status,409);
  assert.equal((await call('backup','PUT',cookie,put(now+100,{...data,xp:30}))).status,200);
  const stored=(await (await call('backup','GET',cookie)).json()).data;
  assert.equal(stored.xp,30);assert.equal('sess' in stored,false);
  assert.equal((await call('backup','PUT',cookie,put(now+200),{Origin:'https://evil.test'})).status,403);
  assert.equal((await call('backup','PUT',cookie,put(now+200),{Origin:''})).status,403);
  assert.equal((await call('backup','PUT',cookie,put(now+200,{stats:{},hist:'bad'}))).status,400);
  assert.equal((await call('backup','PUT',cookie,put(Date.now()+9999999))).status,400);
  assert.equal((await call('backup','PUT',cookie,put(now+300,{...data,huge:'x'.repeat(600000)}))).status,400);
  assert.equal((await call('backup','DELETE',cookie,{revision:1})).status,409);
  assert.equal((await call('backup','DELETE',cookie,{revision:2})).status,200);
  assert.equal((await call('backup','PUT',cookie,put(now+200))).status,409);
  assert.equal((await call('session','DELETE',cookie)).status,200);
  assert.equal((await call('backup','GET',cookie)).status,401);
});
test('restore rejects malformed progress and prototype keys',()=>{
  assert.equal('sess' in progress(data),false);
  assert.throws(()=>progress({...data,stats:JSON.parse('{"__proto__":{}}')}));
  assert.throws(()=>progress({...data,stats:{a:{n:-1}}}));
});
