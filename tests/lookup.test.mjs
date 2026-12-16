import test from 'node:test';
import assert from 'node:assert/strict';
import {buildIndex,findQuestions} from '../lookup.js';

const choice=(q,answer='B',options=['Đúng','Sai'])=>({q,options,answer});
const subject=(id,questions,reviewQuestions=[])=>({
  id,title:id,d:{chapters:[{name:'Bài 1',questions}],reviewQuestions}
});

test('lookup handles accents, Vietnamese đ, punctuation, word order and partial text',()=>{
  const row=choice('Enzym của vi khuẩn đường ruột.');
  const index=buildIndex([subject('Hóa sinh',[row])]);
  for(const query of ['  vi KHUẨN,\n ĐƯỜNG  ','duong ruot','ruột enzym','khuan duo','khuẩn'.normalize('NFD')]){
    assert.deepEqual(findQuestions(index,query).map(r=>r.question),[row]);
  }
  for(const query of ['','  ','?...','vi khuẩn XYZ','sai'])assert.deepEqual(findQuestions(index,query),[]);
});

test('lookup ranks complete phrases first and supports subject filters and formulas',()=>{
  const index=buildIndex([
    subject('a',[choice('H₂O₂'),choice('Phân tử H₂O'),choice('H₂O')]),
    subject('b',[choice('Nước H2O'),choice('Chất trong nước'),choice('Chất nước và khí')])
  ]);
  assert.deepEqual(findQuestions(index,'h2o','a').map(row=>row.question.q),['H₂O','Phân tử H₂O','H₂O₂']);
  assert.deepEqual(findQuestions(index,'chat nuoc').map(row=>row.no),[3,2]);
  assert.deepEqual(findQuestions(index,'H₂O','b').map(row=>row.subject),['b']);
});

test('equal prompts keep their own choices, answer sets and original numbers',()=>{
  const data=subject('Chính trị',[
    {...choice('Câu nào đúng?','AC',['Một','Hai','Ba']),sourceNo:7},
    {...choice('Câu nào đúng?','B',['Bốn','Năm']),sourceNo:8}
  ]);
  const before=structuredClone(data);
  const rows=findQuestions(buildIndex([data]),'cau dung');
  assert.deepEqual(rows.map(r=>[r.variant,r.no,r.answers]),[['1/2',7,[0,2]],['2/2',8,[1]]]);
  assert.deepEqual(data,before);
});

test('ungraded questions remain searchable without guessing an answer',()=>{
  const check={q:'Sự phân bố nước',sourceNo:121,options:['A','B'],explain:'Xem giáo trình.'};
  const keyed={...choice('Câu cần đối chiếu','A'),needsTextbookReview:true,lesson:'Tiết 6'};
  const index=buildIndex([subject('Hóa sinh',[keyed],[check])]);
  const [row]=findQuestions(index,'phan bo nuoc');
  assert.equal(row.no,121);
  assert.deepEqual(row.answers,[]);
  assert.equal(row.question.explain,check.explain);
  assert.equal(index[0].chapter,'Tiết 6');
  assert.equal(index[0].question.needsTextbookReview,true);
  assert.deepEqual(index[0].answers,[0]);
});
