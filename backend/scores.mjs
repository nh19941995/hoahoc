// Totals saved in D1 (migration 0018). Triggers delete a learner's row when their
// answers change, and every row when the catalogue changes. Reading the ranking
// first recalculates the missing rows, so nobody else's answers are expanded.
const fill=(prefix,table,key,source,where,correct,attempted,expired)=>`
INSERT OR REPLACE INTO learner_scores(identity,counts,answered,correct,expired)
SELECT '${prefix}'||id,
 json_group_object(subject,json_array(answered,correct)) FILTER (WHERE subject IS NOT NULL),
 COALESCE(SUM(answered) FILTER (WHERE subject IS NOT NULL),0),
 COALESCE(SUM(correct) FILTER (WHERE subject IS NOT NULL),0),
 (SELECT ${expired} FROM ${table} x WHERE x.${key}=id)
FROM (
 SELECT b.${key} id,c.subject,COUNT(*) answered,SUM(${correct}) correct
 FROM ${table} b JOIN ${where}
 LEFT JOIN json_each(${source}) j ON ${attempted}
 LEFT JOIN question_catalog c ON c.id=j.key
 WHERE NOT EXISTS(SELECT 1 FROM learner_scores s WHERE s.identity='${prefix}'||b.${key})
 GROUP BY b.${key},c.subject
) GROUP BY id`;
const fillAccounts=fill('u:','backups','user_id',"COALESCE(b.payload,'{}'),'$.stats'",
 'profiles p ON p.user_id=b.user_id AND p.blocked=0',
 "CASE WHEN json_extract(j.value,'$.ok')>0 THEN 1 ELSE 0 END","json_extract(j.value,'$.n')>0",
 "json_extract(x.payload,'$.expired')");
const fillGuests=fill('d:','visitor_scores','device_id','b.answers',
 'visitor_devices d ON d.id=b.device_id AND d.rank_user_id IS NULL',
 'j.value','1',"json_extract(x.retention,'$.expired')");

// One transaction: a save between these statements cannot hide a learner.
export async function withScores(db,statement){
 const results=await db.batch([db.prepare(fillAccounts).bind(),db.prepare(fillGuests).bind(),statement]);
 return results[2].results;
}

export async function subjectTotals(db){
 const read=async()=>(await db.prepare('SELECT subject,total,slug FROM subject_totals ORDER BY subject').bind().all()).results;
 const saved=await read();
 if(saved.length)return saved;
 await db.prepare(`INSERT OR REPLACE INTO subject_totals(subject,total,slug)
   SELECT subject,COUNT(*),MIN(substr(id,1,instr(id,'|')-1)) FROM question_catalog GROUP BY subject`).bind().run();
 return read();
}
