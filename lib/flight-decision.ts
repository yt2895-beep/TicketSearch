export type RecommendationTier = "hot" | "watch" | "observe";

export type DecisionResult = {
  /** 数据库内该航线历史 MIN(price)，作为波动与降幅的基准 */
  baselineMin: number;
  /**
   * 波动指数：历史价格序列标准差 / baselineMin（baseline 来自数据库 MIN）
   * 历史条数不足时为 0
   */
  volatilityIndex: number;
  /** ((baselineMin - 当前价) / baselineMin) * 100；当前高于历史最低则为负 */
  dropVsBaselinePercent: number;
  tier: RecommendationTier;
  label: string;
  /** 数据库记录少于 3 条时为 true，前端展示收集中状态 */
  insufficientHistory: boolean;
};

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  const v =
    values.reduce((s, x) => s + (x - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

/**
 * @param historicalPrices 数据库中该航线的历史价格序列（不含本次未写入的现价）
 * @param databaseMin 必须为数据库对该航线的 MIN(price)，作波动分母与降幅基准
 */
export function evaluateFlightDecision(
  currentPrice: number,
  historicalPrices: number[],
  databaseMin: number | null,
): DecisionResult {
  const insufficientHistory =
    historicalPrices.length < 3 || databaseMin == null || databaseMin <= 0;

  if (insufficientHistory) {
    return {
      baselineMin: databaseMin && databaseMin > 0 ? databaseMin : 0,
      volatilityIndex: 0,
      dropVsBaselinePercent: 0,
      tier: "observe",
      label: "⚖️ 建议观察",
      insufficientHistory: true,
    };
  }

  const baseline = databaseMin;
  const histMean = mean(historicalPrices);
  const sigma = stdDev(historicalPrices, histMean);
  const volatilityIndex =
    baseline > 0 ? Math.round((sigma / baseline) * 1000) / 10 : 0;

  const dropVsBaselinePercent =
    baseline > 0
      ? Math.round((((baseline - currentPrice) / baseline) * 100) * 10) / 10
      : 0;

  let tier: RecommendationTier = "observe";
  let label = "⚖️ 建议观察";
  if (dropVsBaselinePercent > 15) {
    tier = "hot";
    label = "🔥 抄底推荐";
  } else if (dropVsBaselinePercent >= 5) {
    tier = "watch";
    label = "✅ 值得关注";
  }

  return {
    baselineMin: Math.round(baseline * 100) / 100,
    volatilityIndex,
    dropVsBaselinePercent,
    tier,
    label,
    insufficientHistory: false,
  };
}
