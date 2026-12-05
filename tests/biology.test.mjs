import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const bank=JSON.parse(readFileSync(new URL('../mon-hoc/sinh-hoc-di-truyen.json',import.meta.url),'utf8'));
test('biology source coverage, answer bounds, explanations and backend catalogue agree',()=>{
 const scored=bank.chapters.flatMap(c=>c.questions),review=bank.reviewQuestions,all=[...scored,...review];
 assert.equal(scored.length,300);assert.equal(review.length,0);assert.equal(all.length,300);assert.equal(bank.chapters.length,10);
 assert.deepEqual(all.map(q=>q.sourceSequence).sort((a,b)=>a-b),Array.from({length:300},(_,i)=>i+1));
 assert.equal(new Set(all.map(q=>q.id)).size,300);
 assert.equal(all.filter(q=>q.options.length===2).length,90);
 for(const q of all){assert(q.q.length>10);assert(q.explain.length>50);assert(q.lesson);assert([2,4].includes(q.options.length));assert(q.options.every(o=>o.length>0&&!/Mình đề xuất|Bản này có độ nhiễu|Chứng cứ\/căn cứ/.test(o)));}
 const confirmed={"shdt-071":"A","shdt-076":"A","shdt-092":"A","shdt-102":"A","shdt-119":"A","shdt-133":"B","shdt-226":"D","shdt-272":"C"};
 assert.equal(scored.filter(q=>q.needsTextbookReview).length,8);
 for(const [id,answer] of Object.entries(confirmed)){const q=scored.find(q=>q.id===id);assert.equal(q.answer,answer);assert(q.explain.includes('Cần đối chiếu giáo trình'));}
 const sql=new DatabaseSync(':memory:');try{
 const dir=new URL('../backend/migrations/',import.meta.url);
 for(const file of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(file,dir),'utf8'));
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM question_catalog WHERE subject=?').get(bank.title).n,300);
 for(const q of scored){assert('ABCD'.slice(0,q.options.length).includes(q.answer));assert.equal(q.answerOrigin,q.needsTextbookReview?'user-confirmed':'assistant-solved');const row=sql.prepare('SELECT * FROM question_catalog WHERE id=?').get(bank.subject+'|'+q.id);assert.equal(row.answer,q.answer);assert.equal(row.question,q.q);assert.deepEqual(JSON.parse(row.options),q.options);}
 for(const q of review){assert.equal(q.answer,undefined);assert.equal(sql.prepare('SELECT id FROM question_catalog WHERE id=?').get(bank.subject+'|'+q.id),undefined);}
 }finally{sql.close()}
});
