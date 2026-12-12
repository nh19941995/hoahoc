import { validSelection } from './answers.js';
// Shared validation for untrusted cloud data. Only known fields survive a restore.
export const MAX_BYTES = 512 * 1024;
const object = x => x && typeof x === 'object' && !Array.isArray(x);
const num = (x, max = 1e9) => Number.isSafeInteger(x) && x >= 0 && x <= max;
const str = (x, n = 200) => typeof x === 'string' && x.length <= n;
const key = k => str(k) && !['__proto__', 'constructor', 'prototype'].includes(k);
function requireValue(ok) { if (!ok) throw new Error('Dữ liệu tiến độ không hợp lệ.'); }
export function sm2State(v) {
  requireValue(object(v) && num(v.repetitions) && num(v.interval, 1e8) && v.interval >= 1 &&
    Number.isFinite(v.ease) && v.ease >= 1.3 && v.ease <= 1e6 && num(v.quality, 5) &&
    num(v.reviewedAt, 8e15) && num(v.dueAt, 8e15));
  return { repetitions:v.repetitions, interval:v.interval, ease:v.ease, quality:v.quality, reviewedAt:v.reviewedAt, dueAt:v.dueAt };
}
function map(x, validate, max = 10000) {
  requireValue(object(x) && Object.keys(x).length <= max);
  const out = Object.create(null);
  for (const [k, v] of Object.entries(x)) { requireValue(key(k)); out[k] = validate(v); }
  return out;
}
export function progress(input) {
  requireValue(object(input) && new TextEncoder().encode(JSON.stringify(input)).length <= MAX_BYTES);
  const out = {
    stats: map(input.stats, v => {
      requireValue(object(v) && num(v.n) && num(v.ok) && v.ok <= v.n && [0, 1].includes(v.last));
      return { n: v.n, ok: v.ok, last: v.last, ...(v.sm2 ? {sm2:sm2State(v.sm2)} : {}) };
    }),
    star: map(input.star || {}, v => { requireValue(v === 1); return 1; }),
    pf: map(input.pf || {}, v => { requireValue(v === 1); return 1; }),
    xp: input.xp || 0, hist: [], dy: null, sess: null, cur: input.cur || null
  };
  requireValue(num(out.xp) && (out.cur === null || str(out.cur)) && Array.isArray(input.hist) && input.hist.length <= 200);
  out.hist = input.hist.map(v => {
    requireValue(object(v) && num(v.t, 1e15) && str(v.mode) && num(v.tot, 10000) && num(v.ok, v.tot) && str(v.sub || ''));
    return {t:v.t, mode:v.mode, tot:v.tot, ok:v.ok, sub:v.sub || ''};
  });
  if (input.dy) {
    requireValue(object(input.dy) && str(input.dy.last, 30) && num(input.dy.n));
    out.dy = {last:input.dy.last, n:input.dy.n};
  }
  if (input.sess) {
    const s = input.sess;
    requireValue(object(s) && str(s.mode) && Array.isArray(s.ids) && s.ids.length <= 10000 && s.ids.every(key) && typeof s.sub === 'boolean');
    out.sess = {mode:s.mode, ids:[...new Set(s.ids)], sub:s.sub, ans:map(s.ans, v => {requireValue(validSelection(v)); return Array.isArray(v)?[...v]:v;})};
    if(s.deadline!==undefined){requireValue(num(s.deadline,8e15)&&s.deadline>0);out.sess.deadline=s.deadline;}
    if(s.rated)out.sess.rated=map(s.rated,v=>{requireValue(num(v,5));return v;});
  }
  return out;
}
