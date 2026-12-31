import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activity, navigation, subjectIcon} from '../study.js';

test('study calendar counts local submission dates and excludes future and older weeks',()=>{
  // Wednesday, first visible Monday is 18 March, exactly 11 weeks earlier.
  const now=new Date(2024,5,5,12);
  const at=(month,day,hour)=>({t:+new Date(2024,month-1,day,hour)});
  const html=activity([at(6,5,0),at(6,5,11),at(6,6,0),at(3,18,0),at(3,17,23)],now);
  assert.match(html,/2 ngày học · 3 bài đã nộp/);
  assert.equal(html.match(/data-intensity=/g).length,80);
  assert.equal(html.match(/data-intensity="2"/g).length,1);
  assert.equal(html.match(/data-intensity="1"/g).length,1);
});

test('navigation selects exactly one destination and custom courses use a local icon',()=>{
  for(const tab of ['study','stats','ranking','lookup','social','account']){
    const html=navigation(tab);
    assert.equal(html.match(/aria-current=/g).length,1);
    assert.match(html,/data-tab="ranking"[^>]+aria-label="Bảng xếp hạng"/);
    assert.match(html,/data-tab="lookup"[^>]*>.*#search.*Tra cứu/);
    assert.doesNotMatch(html,/aria-haspopup/);
    assert.ok(html.includes(`data-tab="${tab}" aria-current="page"`));
  }
  assert.match(navigation('cards'),/data-tab="study" aria-current="page"/);
 assert.equal(subjectIcon('new-course'),subjectIcon(''));
  assert.match(subjectIcon('new-course'),/icons.svg#book-open/);
});

test('only admins have a direct management destination in the main navigation',()=>{
  assert.doesNotMatch(navigation('social'),/data-tab="admin"/);
  const admin=navigation('admin',true);
  assert.match(admin,/data-tab="admin" aria-current="page"[^>]*>.*Quản trị/);
  assert.equal(admin.match(/aria-current=/g).length,1);
  assert.equal(navigation('ranking',true).match(/aria-current=/g).length,1);
});
