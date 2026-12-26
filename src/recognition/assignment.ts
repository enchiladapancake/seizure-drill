/** Enumerate the small assignment matrix and record the cheapest alternative for each detection. */
export function match(
  costs: readonly number[][],
  trackCount: number,
  unmatchedCost: number,
  ambiguityMargin: number,
) {
  const current = Array<number>(costs.length).fill(-1);
  const alternatives = costs.map(() =>
    Array<number>(trackCount + 1).fill(Infinity),
  );
  let best = current.slice();
  let bestCost = Infinity;

  function visit(row: number, used: number, total: number) {
    if (row === costs.length) {
      if (total < bestCost) {
        bestCost = total;
        best = current.slice();
      }
      current.forEach((index, detection) => {
        const options = alternatives[detection]!;
        options[index + 1] = Math.min(options[index + 1]!, total);
      });
      return;
    }
    current[row] = -1;
    visit(row + 1, used, total + unmatchedCost);
    costs[row]!.forEach((value, index) => {
      const mask = 1 << index;
      if (!Number.isFinite(value) || used & mask) return;
      current[row] = index;
      visit(row + 1, used | mask, total + value);
    });
  }

  visit(0, 0, 0);
  const ambiguous = new Set<number>();
  const disputed = new Set<number>();
  alternatives.forEach((options, detection) => {
    const preferred = best[detection]!;
    options.forEach((value, option) => {
      const alternative = option - 1;
      if (alternative === preferred || value > bestCost + ambiguityMargin)
        return;
      ambiguous.add(detection);
      if (preferred >= 0) disputed.add(preferred);
      if (alternative >= 0) disputed.add(alternative);
    });
  });
  return { best, ambiguous, disputed };
}
