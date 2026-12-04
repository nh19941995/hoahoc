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
