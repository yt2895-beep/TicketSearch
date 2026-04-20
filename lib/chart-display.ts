/** 与历史合并展示用的轻量模拟序列（仅当真实样本不足时填充） */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type ChartPoint = { label: string; price: number };

export type ChartPointWithTime = ChartPoint & { at: number };

export function toChartRowsWithTime(
  rows: { price: number; created_at: string }[],
): ChartPointWithTime[] {
  return rows.map((r) => {
    const at = new Date(r.created_at).getTime();
    const d = new Date(at);
    const label = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return { label, price: r.price, at };
  });
}

/**
 * 真实记录 ≥3：仅展示数据库点。
 * 否则：在最早真实点之前插入若干模拟日点，与真实数据合并后按时间排序（标签带「估」表示模拟）。
 */
export function mergeDisplayChartPoints(
  realRows: { price: number; created_at: string }[],
  currentPrice: number,
  seedKey: string,
): { points: ChartPoint[]; usesSimulation: boolean } {
  const real = toChartRowsWithTime(realRows);
  if (real.length >= 3) {
    return {
      points: real.map(({ label, price }) => ({ label, price })),
      usesSimulation: false,
    };
  }

  const target = 7;
  const need = Math.max(0, target - real.length);
  let h = hashString(seedKey);
  const firstAt = real[0]?.at ?? Date.now();
  const synth: ChartPointWithTime[] = [];

  for (let i = need; i >= 1; i--) {
    h = Math.imul(h, 1664525) + 1013904223;
    const at = firstAt - i * 86400000;
    const jitter = ((h % 140) - 70) / 1000;
    const price = Math.max(1, Math.round(currentPrice * (1 + jitter)));
    const d = new Date(at);
    const label = `${d.getMonth() + 1}/${d.getDate()}·估`;
    synth.push({ label, price, at });
  }

  const merged = [...synth, ...real].sort((a, b) => a.at - b.at);
  return {
    points: merged.map(({ label, price }) => ({ label, price })),
    usesSimulation: need > 0,
  };
}
