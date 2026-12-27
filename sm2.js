// SM-2: https://super-memory.org/english/ol/sm2.htm
export function review(previous, quality, now = Date.now()) {
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) throw new Error('Điểm SM-2 phải từ 0 đến 5.');
  const old = previous || { repetitions: 0, interval: 0, ease: 2.5 };
  const repetitions = quality < 3 ? 0 : old.repetitions + 1;
  const interval = quality < 3 || repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.ceil(old.interval * old.ease);
  const ease = Math.max(1.3, Math.round((old.ease + .1 - (5-quality)*(.08+(5-quality)*.02))*100)/100);
  return { repetitions, interval, ease, quality, reviewedAt: now, dueAt: now + interval * 86400000 };
}

export function dueQuestions(questions, stats, now = Date.now()) {
  return questions.filter(q => stats[q.id]?.sm2?.dueAt <= now)
    .sort((a,b) => stats[a.id].sm2.dueAt - stats[b.id].sm2.dueAt);
}

// A manual rating applies to the answer it followed. Old backups lack "at".
export function isLearned(stat) {
 if(stat?.last!==1)return false;
 if(stat.sm2 && (!stat.at || stat.sm2.reviewedAt>=stat.at))return stat.sm2.quality>=4;
 return stat.n>0 && stat.ok>0;
}
export function masteryProgress(questions, stats) {
 const ids=[...new Set(questions.map(q=>q.id))];
 const learned=ids.filter(id=>isLearned(stats[id])).length;
 return {learned,total:ids.length,percent:ids.length?Math.round(learned/ids.length*100):0};
}
