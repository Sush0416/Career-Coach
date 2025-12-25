/**
 * Chart utilities for PerformanceChart
 */

/**
 * Return detailed points (one per assessment) with timestamp, date label and numeric score
 * @param {Array} assessments
 */
export function detailedPoints(assessments = []) {
  return [...assessments]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map((a) => ({
      ts: new Date(a.createdAt).getTime(),
      date: new Date(a.createdAt).toISOString().slice(0, 10), // YYYY-MM-DD for consistency
      label: new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
      score: Number(a.quizScore) || 0,
    }));
}

/**
 * Aggregate assessments by date (YYYY-MM-DD), return avg score and count
 * @param {Array} assessments
 */
export function aggregateByDate(assessments = []) {
  const byDate = {};
  for (const a of assessments) {
    const d = new Date(a.createdAt).toISOString().slice(0, 10);
    if (!byDate[d]) byDate[d] = { sum: 0, count: 0, samples: [] };
    const s = Number(a.quizScore) || 0;
    byDate[d].sum += s;
    byDate[d].count += 1;
    byDate[d].samples.push({ date: a.createdAt, score: s });
  }

  return Object.keys(byDate)
    .sort()
    .map((d) => ({
      iso: d,
      date: new Date(d).toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
      score: Math.round((byDate[d].sum / byDate[d].count) * 10) / 10,
      count: byDate[d].count,
      samples: byDate[d].samples,
      ts: new Date(d).getTime(),
    }));
}
