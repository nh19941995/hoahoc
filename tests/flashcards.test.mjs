import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {decks} from '../flashcard-decks.js';
import {images} from '../flashcard-images.js';
import {CARDS_KEY,cardsIn,createStore,deckIdFor,newRound,shuffleFrom,tally} from '../flashcards.js';

const deck=decks['hoa-sinh'];
const root=new URL('../',import.meta.url);

test('every card has a unique stable id, two sides and a named group',()=>{
 for(const {title,groups} of Object.values(decks)){
   assert.ok(title);
   assert.equal(new Set(groups.map(g=>g.id)).size,groups.length);
   for(const g of groups){assert.ok(g.id&&g.name);assert.ok(g.cards.length);}
   const cards=groups.flatMap(g=>g.cards);
   assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
   assert.equal(new Set(cards.map(c=>c.front)).size,cards.length);
   for(const c of cards){assert.match(c.id,/^[a-z0-9-]+$/);assert.ok(c.front.trim()&&c.back.trim());}
 }
 assert.deepEqual(deck.groups.map(g=>g.id),['enzym','glucid','lipid','chuyen-hoa','protein','sac-to-mat','hormon']);
 assert.equal(cardsIn(deck).length,76);
 assert.equal(JSON.parse(readFileSync(new URL('mon-hoc/hoa-sinh.json',root),'utf8')).subject,'hoa-sinh');
});

test('every picture exists, is small and credits an open licence; no file is left over',()=>{
 for(const [id,entries] of Object.entries(images)){
   const known=new Set(cardsIn(decks[id]).map(c=>c.id)),files=[];
   for(const [card,image] of Object.entries(entries)){
     assert.ok(known.has(card),card);
     const url=new URL(image.file,root);
     assert.match(image.file,/^anh-the\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/);
     assert.ok(existsSync(url),image.file);
     assert.ok(statSync(url).size<=80*1024,image.file);
     assert.ok(image.width>0&&image.height>0&&image.alt&&image.author,card);
     assert.match(image.license,/^(Phạm vi công cộng|CC0|CC BY(-SA)? \d\.\d)/,card);
     if(image.license!=='Phạm vi công cộng')assert.match(image.licenseUrl,/^https:\/\/creativecommons\.org\//,card);
     assert.match(image.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/,card);
     files.push(image.file.split('/').at(-1));
   }
   assert.deepEqual(readdirSync(new URL('anh-the/'+id+'/',root)).sort(),[...new Set(files)].sort());
 }
});

test('filters, progress and rounds follow the marks',()=>{
 const cards=cardsIn(deck,'lipid'),[a,b,c]=cards.map(x=>x.id);
 assert.equal(cards.length,9);assert.ok(cards.every(x=>x.group==='Lipid'));
 const marks={[a]:1,[b]:0};
 assert.deepEqual(tally(cards,marks),{known:1,again:1,unseen:7,total:9});
 assert.deepEqual(newRound(cards,marks).ids,cards.map(x=>x.id));
 assert.equal(newRound(cards,marks).ids[newRound(cards,marks).pos],c,'resumes at the first card without a mark');
 assert.deepEqual(newRound(cards,marks,true),{ids:[b],pos:0,flipped:false});
 assert.equal(newRound(cards,Object.fromEntries(cards.map(x=>[x.id,1]))).pos,0);
 const ids=cards.map(x=>x.id),mixed=shuffleFrom(ids,2,()=>0);
 assert.deepEqual(mixed.slice(0,2),ids.slice(0,2));
 assert.notDeepEqual(mixed,ids);assert.deepEqual([...mixed].sort(),[...ids].sort());
 assert.equal(deckIdFor('hoa-sinh'),'hoa-sinh');assert.equal(deckIdFor('toString'),null);
});

test('marks survive a reload, ignore damaged data and leave other storage alone',()=>{
 const data=new Map([['hoa-dai-cuong-quiz-v1','keep']]);
 const storage=()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)});
 const first=createStore(storage);
 first.mark('hoa-sinh','insulin',true);first.mark('hoa-sinh','glucagon',false);
 assert.deepEqual(createStore(storage).marks('hoa-sinh'),{insulin:1,glucagon:0});
 first.reset('hoa-sinh',['insulin']);
 assert.deepEqual(createStore(storage).marks('hoa-sinh'),{glucagon:0});
 assert.equal(data.get('hoa-dai-cuong-quiz-v1'),'keep');assert.equal(first.failed,false);
 for(const broken of ['{','null','[]','{"hoa-sinh":5}','{"hoa-sinh":{"insulin":"x","missing":1}}']){
   data.set(CARDS_KEY,broken);
   assert.deepEqual(createStore(storage).marks('hoa-sinh'),{});
 }
});

test('a full or blocked storage still lets the learner continue',()=>{
 const full=createStore(()=>({getItem:()=>null,setItem(){throw new Error('QuotaExceededError');}}));
 const blocked=createStore(()=>{throw new Error('SecurityError');});
 for(const store of [full,blocked]){
   store.mark('hoa-sinh','insulin',true);
   assert.equal(store.marks('hoa-sinh').insulin,1);assert.equal(store.failed,true);
 }
});
