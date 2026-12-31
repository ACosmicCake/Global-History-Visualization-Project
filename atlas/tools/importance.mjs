// Sets each record's importance score from its ratings in atlas/importance.json (definition: atlas/IMPORTANCE.md).
// Usage: node atlas/tools/importance.mjs          apply the ratings to the records
//        node atlas/tools/importance.mjs --check  list records whose score or ratings are out of step; change nothing
//        node atlas/tools/importance.mjs --audit  list ratings that break a rule or need a second look; change nothing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, allRecords, readJSON, save, today, acquireLock } from './lib.mjs';

// b (built on it) takes the place of l (leverage) in the six-level method
export const totalOf = ({ r, d, t, l, b }) => r + d + t + (b ?? l);

// Ratings a person should look at again. It judges nothing itself: it applies the rules of IMPORTANCE.md that can be
// checked from the data (rules 4 and 11, a missing rating) and finds totals one point from the 3/4 and 4/5 lines
// (only for ratings scored by their total; the others were given a level by separate raters).
export function audit(recs, ratings, plan = []) {
  const planned = new Map(plan.map(p => [p.id, p])), of = id => ratings[id] || planned.get(id)?.rating;
  const year = x => x.when?.start?.year, byId = new Map(recs.map(x => [x.id, x]));
  const out = { unratedTop: [], partOverWhole: [], recentTime: [], borderline: [], noReason: [] };
  for (const x of recs) {
    const v = of(x.id);
    if (!v) { if (x.importance.score >= 4) out.unratedTop.push(x.id); continue; }
    if (year(x) >= 2001 && v.t > 2) out.recentTime.push(x.id);
    for (const l of x.related || []) {
      const w = l.type === 'part_of' && byId.has(l.id) && of(l.id);
      const [a, b] = v.level && w?.level ? [v.level, w.level] : w ? [totalOf(v), totalOf(w)] : [0, 0];
      if (a > b) out.partOverWhole.push(`${x.id} (${a}) is part of ${l.id} (${b})`);
    }
    if (!v.level && [9, 10, 12, 13].includes(totalOf(v))) out.borderline.push(x.id);
    if (scoreOf(v) >= 4 && !v.why && !planned.get(x.id)?.why) out.noReason.push(x.id);
  }
  return out;
}

// A level chosen by separate raters against the benchmarks is the score. Without one, the total decides, up to 5: level 6 is
// never reached by a total.
export function scoreOf({ r, d, t, l, level }) {
  if (level) return level;
  const total = r + d + t + l;
  if (total >= 13) return r >= 3 && l >= 3 ? 5 : 4;
  if (total >= 10) return 4;
  if (total >= 7) return 3;
  if (total >= 4) return 2;
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const ratings = readJSON('importance.json', {});
  const recs = allRecords().filter(x => x.status !== 'stub' && x.importance);
  const unrated = recs.filter(x => !ratings[x.id]).map(x => x.id);
  if (process.argv.includes('--audit')) {
    for (const [k, ids] of Object.entries(audit(recs, ratings, readJSON('plan-4-5.json', [])))) {
      console.log(`${k}: ${ids.length}`);
      if (['unratedTop', 'partOverWhole', 'recentTime'].includes(k) || process.argv.includes('--all')) ids.forEach(i => console.log(`  ${i}`));
    }
    process.exit(0);
  }
  const stale = recs.filter(x => ratings[x.id] && scoreOf(ratings[x.id]) !== x.importance.score);
  if (check) {
    console.log(`${unrated.length} unrated, ${stale.length} out of step`);
    [...unrated, ...stale.map(x => x.id)].forEach(id => console.log(`  ${id}`));
    process.exit(unrated.length || stale.length ? 1 : 0);
  }
  acquireLock();
  for (const rec of stale) {
    rec.importance.score = scoreOf(ratings[rec.id]);
    rec.updated = today();
    if (rec.published_at != null) {
      rec.record_version = (rec.record_version || 0) + 1;
      rec.changelog = [...(rec.changelog || []), { date: today(), version: rec.record_version, change: 'corrected' }];
    }
    save(rec);
  }
  if (stale.length) fs.appendFileSync(path.join(ROOT, 'changelog.md'), `${today()} · ${stale.length} records · corrected · rescored against atlas/IMPORTANCE.md; ratings in atlas/importance.json\n`, 'utf8');
  console.log(`rescored ${stale.length} of ${recs.length}; ${unrated.length} unrated`);
  unrated.forEach(id => console.log(`  unrated: ${id}`));
}
