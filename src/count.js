/**
 * Count histories with first and latest H at 1, current H and last change at n.
 * @param {number} n Number of synthetic scoring instants (3–64).
 * @returns {{total: bigint, distribution: {returns: number, count: bigint, example: string}[]}}
 */
export function family(n) {
  if (!Number.isInteger(n) || n < 3 || n > 64) {
    throw new RangeError("Expected 3–64 scoring instants");
  }

  // Before the forced final RH transition, choose an odd number of gaps
  // to switch labels. Walk row n−2 of Pascal's triangle one entry at a time.
  const gaps = n - 2;
  const distribution = [];
  let count = 1n;
  for (let k = 1; k <= gaps; k++) {
    count = (count * BigInt(gaps - k + 1)) / BigInt(k);
    if (k % 2 === 0) continue;
    const returns = (k + 1) / 2;
    const example = "H".repeat(n - 2 * returns) + "RH".repeat(returns);
    distribution.push({ returns, count, example });
  }
  return { total: 2n ** BigInt(n - 3), distribution };
}
