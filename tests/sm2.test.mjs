import test from 'node:test';
import assert from 'node:assert/strict';
import {review,dueQuestions} from '../sm2.js';
import {progress} from '../progress.js';

test('SM-2 intervals, ease floor, failure and relearning',()=>{
  let s=review(null,4,1000);
  assert.equal(s.interval,1);assert.equal(s.ease,2.5);
  s=review(s,4,2000);assert.equal(s.interval,6);
  s=review(s,5,3000);assert.equal(s.interval,15);assert.equal(s.ease,2.6);
  s=review(s,0,4000);assert.equal(s.repetitions,0);assert.equal(s.interval,1);
  for(let i=0;i<20;i++)s=review(s,0,5000);
  assert.equal(s.ease,1.3);
  s=review(s,3,6000);assert.equal(s.interval,1);assert.equal(s.repetitions,1);
  assert.equal(s.dueAt,6000+86400000);
  assert.throws(()=>review(null,6));
});
test('due queue excludes ungraded questions and orders overdue questions',()=>{
  assert.deepEqual(dueQuestions([{id:'a'},{id:'b'},{id:'c'},{id:'d'}],{
    a:{sm2:{dueAt:20}},b:{sm2:{dueAt:10}},c:{sm2:{dueAt:31}}
  },30).map(q=>q.id),['b','a']);
});
test('cloud round trip retains scheduling and zero grade; legacy progress still valid',()=>{
  const sm2=review(null,0,1000),data={stats:{a:{n:1,ok:0,last:0,sm2}},hist:[],sess:{mode:'Ôn',ids:['a'],ans:{a:1},sub:true,rated:{a:0}}};
  const saved=progress(data);
  assert.deepEqual(saved.stats.a.sm2,sm2);assert.equal(saved.sess.rated.a,0);
  assert.deepEqual(progress({stats:{a:{n:1,ok:0,last:0}},hist:[]}).stats.a,{n:1,ok:0,last:0});
  assert.throws(()=>progress({...data,stats:{a:{n:1,ok:0,last:0,sm2:{...sm2,ease:NaN}}}}));
});

test('exam deadline survives cloud restore and rejects invalid timestamps',()=>{
 const data={stats:{},hist:[],sess:{mode:'Thi thử',ids:['a'],ans:{},sub:false,deadline:1800000000000}};
 assert.equal(progress(data).sess.deadline,data.sess.deadline);
 for(const deadline of [-1,0,'tomorrow',NaN])assert.throws(()=>progress({...data,sess:{...data.sess,deadline}}));
});
