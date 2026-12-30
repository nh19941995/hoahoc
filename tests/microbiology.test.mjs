import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setup} from './api-fixture.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../mon-hoc/'+name,import.meta.url),'utf8'));
const bank=read('vi-sinh-ky-sinh-trung.json');
test('microbiology bank is listed, complete and matches the backend catalogue',ctx=>{
 assert(read('danh-sach.json').includes('vi-sinh-ky-sinh-trung.json'));
 const all=bank.chapters.flatMap(c=>c.questions);
 assert.deepEqual(all.map(q=>q.sourceNo),Array.from({length:200},(_,i)=>i+1));
 assert.equal(new Set(all.map(q=>q.id)).size,200);
 const t=setup();ctx.after(()=>t.sql.close());
 assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM question_catalog WHERE subject=?').get(bank.title).n,200);
 for(const q of all){
   assert.equal(q.options.length,q.sourceNo<=70?2:4);
   assert(q.options.every(Boolean)&&q.explain.length>50);
   assert('ABCD'.slice(0,q.options.length).includes(q.answer));
   // The source has no key: never present these answers as the lecturer's.
   assert.equal(q.answerOrigin,'assistant-solved');
   assert.equal(Boolean(q.needsTextbookReview),q.explain.includes('Cần đối chiếu giáo trình'));
   const row=t.sql.prepare('SELECT * FROM question_catalog WHERE id=?').get(bank.subject+'|'+q.id);
   assert.equal(row.answer,q.answer);assert.equal(row.question,q.q);assert.deepEqual(JSON.parse(row.options),q.options);
 }
 assert.equal(all.filter(q=>q.needsTextbookReview).length,bank.source.textbookReviewQuestionCount);
});
