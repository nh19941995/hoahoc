import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

test('statistics answers follow the source Excel file and match the backend catalogue',()=>{
 const bank=JSON.parse(readFileSync(new URL('../mon-hoc/xac-suat-thong-ke.json',import.meta.url),'utf8')),questions=bank.chapters.flatMap(c=>c.questions);
 assert.equal(questions.length,300);
 const source={'002':'C','019':'C','044':'A','063':'A','098':'A','208':'B','284':'A'};
 for(const [n,answer]of Object.entries(source))assert.equal(questions.find(q=>q.id==='xstk-'+n).answer,answer);
 assert.equal(questions.find(q=>q.id==='xstk-019').options[3],'P(A∪B)=P(A)+P(B)-P(A∩B)');
 assert.deepEqual(questions.find(q=>q.id==='xstk-208').options,['152','153','139','150']);
 const sql=new DatabaseSync(':memory:');try{
 const dir=new URL('../backend/migrations/',import.meta.url);for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
 for(const q of questions){const row=sql.prepare('SELECT * FROM question_catalog WHERE id=?').get(bank.subject+'|'+q.id);assert.equal(row.answer,q.answer);assert.equal(row.question,q.q);assert.deepEqual(JSON.parse(row.options),q.options);}
 }finally{sql.close();}
});
