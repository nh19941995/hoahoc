import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {api,DailyUsage} from '../backend/worker.mjs';
import {countRows} from '../backend/quota.mjs';
import {setup} from './api-fixture.mjs';

const today = () => new Date().toISOString().slice(0,10);
function counter(t, seed) {
  const storage = new DatabaseSync(':memory:');
  t.after(()=>storage.close());
  const sql = {exec:(query,...args)=>storage.prepare(query).all(...args)};
  const restart = () => new DailyUsage({storage:{sql}},{USAGE_START:seed});
  const meter = restart();
  const send = (data={},instance=meter) => instance.fetch(new Request('https://usage.internal/',{
    method:'POST',body:JSON.stringify({day:today(),rowsRead:0,rowsWritten:0,...data})
  }));
  return {send,restart,sql,meter};
}

test('90% of either D1 allowance trips the alert and persists on restart',async t=>{
  for(const [key,limit] of [['rowsRead',4_500_000],['rowsWritten',90_000]]){
    const {send,restart}=counter(t);
    assert.equal((await send({[key]:limit-1})).status,204);
    assert.equal((await send({[key]:1})).status,200);
    assert.equal((await send({},restart())).status,200);
  }
});

test('counters reset at UTC midnight and discard a late previous-day request',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-29T23:59:59Z')});
  const day=today();
  const {send,sql}=counter(t,day+',89999,10,10');
  assert.equal((await send()).status,200);
  t.mock.timers.tick(1000);
  assert.equal((await send()).status,204);
  assert.equal((await send({day,rowsRead:5_000_000})).status,204);
  const [row]=sql.exec('SELECT * FROM usage');
  assert.deepEqual({...row},{id:1,day:today(),requests:1,reads:0,writes:0});
});

test('D1 metadata is counted once for first, all, run and batch, including index writes',async()=>{
  const usage={rowsRead:0,rowsWritten:0};
  const read={results:[{n:1}],meta:{rows_read:3,rows_written:0}};
  const write={meta:{changes:1,rows_read:1,rows_written:2}};
  const stmt={bind:()=>stmt,all:async()=>read,run:async()=>write};
  const db=countRows({prepare:()=>stmt,batch:async statements=>{
    assert.deepEqual(statements,[stmt,stmt]);return [read,write];
  }},usage);
  assert.equal((await db.prepare('').bind(1).first()).n,1);
  assert.equal(await db.prepare('').all(),read);
  assert.equal(await db.prepare('').run(),write);
  assert.deepEqual(await db.batch([db.prepare(''),db.prepare('').bind(2)]),[read,write]);
  assert.deepEqual(usage,{rowsRead:11,rowsWritten:4});
});

test('a failed meter leaves session cookies and the D1 backup API usable',async t=>{
  const {DB,sql}=setup();
  t.after(()=>sql.close());
  const env={DB,GOOGLE_CLIENT_ID:'test',USAGE:{idFromName(){throw Error('unavailable');}}};
  const login=await api(new Request('https://quiz.test/api/session',{
    method:'POST',headers:{Origin:'https://quiz.test',Authorization:'Bearer test'}
  }),env,async()=>({sub:'student'}));
  assert.equal(login.status,200);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const response=await api(new Request('https://quiz.test/api/backup',{headers:{cookie}}),env);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-Quiz-Quota'),null);
});

test('both hosts share the request limit and clients get only a UTC warning date',async t=>{
  const {meter}=counter(t,today()+',89998,0,0');
  const env={USAGE:{idFromName:name=>name,get:id=>{
    assert.equal(id,'daily');
    return {fetch:(url,options)=>meter.fetch(new Request(url,options))};
  }}};
  const call=host=>api(new Request('https://'+host+'/api/config'),env);
  assert.equal((await call('tronghieu.pages.dev')).headers.get('X-Quiz-Quota'),null);
  const r=await call('hoahoc.goc-on-tap.workers.dev');
  assert.equal(r.headers.get('X-Quiz-Quota'),today());
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.equal((await call('tronghieu.pages.dev')).headers.get('X-Quiz-Quota'),today());
});
