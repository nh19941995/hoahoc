import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {answerIndices,validSelection,isCorrect,toggleChoice,answerLabel} from '../answers.js';
import {progress} from '../progress.js';

test('multi-answer grading requires the exact set, independent of order',()=>{
 assert.deepEqual(answerIndices('BD',4),[1,3]);
 assert(isCorrect([3,1],[1,3]));
 for(const value of [undefined,[],[1],[1,2,3],[1,1],[-1,1],['1',3]])assert.equal(isCorrect(value,[1,3]),false);
 assert(isCorrect(0,[0]));assert(isCorrect([0],0));assert(!isCorrect(1,0));
 assert.deepEqual(toggleChoice([0],1,true),[0,1]);assert.deepEqual(toggleChoice([0,1],0,true),[1]);
 assert.equal(toggleChoice([0,1],2,false),2);assert.equal(answerLabel([0,2]),'A, C');
 for(const key of ['AA','AG','',[],['A','A']])assert.throws(()=>answerIndices(key,4));
 assert(!validSelection([0,4],4));
});

test('cloud restore preserves multi-answer drafts and legacy single answers',()=>{
 const input={stats:{},hist:[],sess:{mode:'Thi thử',ids:['a','b'],sub:false,ans:{a:[2,0],b:1},deadline:Date.now()+60000}};
 const restored=progress(JSON.parse(JSON.stringify(input)));
 assert.deepEqual(restored.sess.ans.a,[2,0]);assert.equal(restored.sess.ans.b,1);assert.equal(restored.sess.deadline,input.sess.deadline);
 for(const bad of [[0,0],[6],['A'],[],[null]])assert.throws(()=>progress({...input,sess:{...input.sess,ans:{a:bad}}}));
});

test('politics catalogue preserves every source answer and all banks remain valid',()=>{
 const base=new URL('../mon-hoc/',import.meta.url), bank=JSON.parse(readFileSync(new URL('chinh-tri.json',base),'utf8'));
 const questions=bank.chapters.flatMap(c=>c.questions);assert.equal(bank.chapters.length,10);assert(bank.chapters.every(c=>!c.name.includes("phần")));assert.equal(new Set(questions.map(q=>q.id)).size,694);assert.equal(questions.length,694);assert.equal(questions.filter(q=>answerIndices(q.answer).length>1).length,24);
 const sql=new DatabaseSync(':memory:');try{
 const dir=new URL('../backend/migrations/',import.meta.url);for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM question_catalog WHERE subject=?').get(bank.title).n,694);
 for(const [i,c]of bank.chapters.entries())for(const[j,q]of c.questions.entries()){
 const row=sql.prepare('SELECT * FROM question_catalog WHERE id=?').get(bank.subject+'|'+(q.id??`${i+1}-${j+1}`));
 assert.equal(row.answer,q.answer);assert.equal(row.question,q.q);assert.deepEqual(JSON.parse(row.options),q.options);
 }
 for(const file of JSON.parse(readFileSync(new URL('danh-sach.json',base),'utf8'))){const d=JSON.parse(readFileSync(new URL(file,base),'utf8'));for(const c of d.chapters)for(const q of c.questions)assert(answerIndices(q.answer,q.options.length).length);}
 }finally{sql.close();}
});
