"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Plane, Radar, RefreshCw } from "lucide-react";
import { FlightPriceChart } from "./components/FlightPriceChart";

type ApiDecision = {
  baselineMin: number;
  volatilityIndex: number;
  dropVsBaselinePercent: number;
  tier: string;
  label: string;
  insufficientHistory: boolean;
};

type ApiFlight = {
  origin: string;
  originLabel: string;
  destination: string;
  destinationLabel: string;
  price: number;
  currency: string;
  airline: string;
  departureAt: string;
  returnAt?: string;
  transferSummary: string;
  depDateForLinks: string;
  compareSjcPrice: number | null;
  compareSfoPrice: number | null;
  compareSjcAirline: string | null;
  compareSfoAirline: string | null;
  historyCount: number;
  historyCollecting: boolean;
  historyChartPoints: { label: string; price: number }[];
  displayChartPoints: { label: string; price: number }[];
  displayChartUsesSimulation: boolean;
  decision: ApiDecision;
};

type ApiOk = {
  ok: true;
  supabaseConfigured: boolean;
  persistError?: string | null;
  updatedAt: string;
  bayDestinations: string[];
  origins: string[];
  hero: {
    title: string;
    subtitle: string;
    highlightPrice: number | null;
    highlightOriginLabel: string | null;
    highlightDestination: string | null;
  };
  flights: ApiFlight[];
};

type ApiErr = { ok: false; error: string };

function tierStyles(tier: string) {
  if (tier === "hot")
    return "bg-orange-500/10 text-orange-700 ring-orange-500/15";
  if (tier === "watch")
    return "bg-emerald-500/10 text-emerald-800 ring-emerald-500/15";
  return "bg-zinc-500/8 text-zinc-700 ring-zinc-500/10";
}

function buildQunarUrl(origin: string, arr: string, depDate: string) {
  return `https://m.qunar.com/flight/list?depCity=${encodeURIComponent(origin)}&arrCity=${encodeURIComponent(arr)}&depDate=${encodeURIComponent(depDate)}`;
}

export default function Home() {
  const [data, setData] = useState<ApiOk | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedOrigin, setSelectedOrigin] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/prices", { cache: "no-store" });
      const json = (await res.json()) as ApiOk | ApiErr;
      if (!json.ok) {
        setData(null);
        setErr("error" in json ? json.error : "加载失败");
        return;
      }
      setData(json);
      if (json.flights[0]) setSelectedOrigin(json.flights[0].origin);
    } catch {
      setData(null);
      setErr("网络异常，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => data?.flights.find((f) => f.origin === selectedOrigin) ?? null,
    [data, selectedOrigin],
  );

  const selectedQunar = useMemo(() => {
    if (!selected) return null;
    return buildQunarUrl(selected.origin, selected.destination, selected.depDateForLinks);
  }, [selected]);

  return (
    <div className="min-h-full bg-[#f5f5f7] text-zinc-900">
      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-12 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-zinc-500">
              SJC / SFO 湾区智能比价
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
              中美机票决策仪表盘
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-600">
              每次刷新会请求 Aviasales 缓存并写入 Supabase 表{" "}
              <code className="rounded bg-zinc-200/80 px-1 py-0.5 text-xs">flight_prices</code>
              ；走势图为真实历史，样本不足时与短期模拟点合并展示。请用「去哪儿」一键核实。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center justify-center gap-2 self-start rounded-full bg-[#0071e3] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#0077ed]"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            刷新比价（拉取并写入数据库）
          </button>
        </header>

        {data?.persistError && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            {data.persistError}
          </div>
        )}

        {data && !data.supabaseConfigured && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            未检测到 Supabase 环境变量：无法写入{" "}
            <code className="rounded bg-amber-100/90 px-1 py-0.5 text-xs">flight_prices</code>
            。请配置 SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY。
          </p>
        )}

        <section className="overflow-hidden rounded-[28px] bg-white p-8 shadow-sm ring-1 ring-black/5 sm:p-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-medium text-[#0071e3]">
                <Radar className="size-3.5" />
                {data?.hero.title ?? "湾区比价扫描"}
              </div>
              <p className="text-xl font-semibold leading-snug tracking-tight text-zinc-950 sm:text-2xl">
                {loading ? "正在为你猎取湾区低价…" : (data?.hero.subtitle ?? err ?? "暂无数据")}
              </p>
              {data?.hero.highlightPrice != null && (
                <p className="text-sm text-zinc-500">
                  参考货币 USD · 更新时间{" "}
                  {new Date(data.updatedAt).toLocaleString("zh-CN", {
                    hour12: false,
                  })}
                </p>
              )}
              {data?.hero.highlightPrice != null && (
                <p className="text-xs leading-relaxed text-zinc-500">
                  数据来自 Aviasales（Travelpayouts 缓存），可能存在 1–2
                  小时延迟，请点击「去哪儿」核实最终价。
                </p>
              )}
            </div>
            {data?.hero.highlightPrice != null && (
              <div className="text-right">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  湾区最优参考价
                </p>
                <p className="text-4xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">
                  <span className="align-top text-2xl text-zinc-500">$</span>
                  {data.hero.highlightPrice}
                </p>
                {data.hero.highlightDestination && (
                  <p className="mt-1 text-xs text-zinc-500">
                    落地 {data.hero.highlightDestination}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {err && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {err}
          </div>
        )}

        {selected && !err && (
          <section className="rounded-[28px] bg-white p-6 shadow-sm ring-1 ring-black/5 sm:p-8">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-zinc-950">价格走势</h2>
                <p className="text-xs text-zinc-500">
                  {selected.originLabel} → {selected.destinationLabel}
                  {selected.historyCount > 0 && (
                    <span> · 数据库真实 {selected.historyCount} 条</span>
                  )}
                </p>
                {selected.displayChartUsesSimulation && (
                  <p className="mt-2 text-xs leading-relaxed text-amber-800">
                    真实样本不足 3 条：曲线已合并少量「·估」模拟点以便预览，刷新落库后会逐步变为纯真实走势。
                  </p>
                )}
              </div>
              {selectedQunar && (
                <a
                  href={selectedQunar}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
                >
                  去哪儿核实本航线
                  <ExternalLink className="size-3.5 opacity-80" />
                </a>
              )}
            </div>
            {selected.displayChartPoints.length > 0 ? (
              <FlightPriceChart
                points={selected.displayChartPoints}
                currency={selected.currency}
              />
            ) : (
              <div className="flex min-h-48 items-center justify-center rounded-2xl bg-zinc-50 text-sm text-zinc-500 ring-1 ring-black/5">
                暂无可用走势数据
              </div>
            )}
          </section>
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-zinc-950">湾区比价列表</h2>
            <span className="text-xs text-zinc-500">点击卡片切换走势</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(data?.flights ?? []).map((f) => {
              const active = f.origin === selectedOrigin;
              const arr = f.destination;
              const qunar = buildQunarUrl(f.origin, arr, f.depDateForLinks);
              const ctrip = `https://m.ctrip.com/html5/flight/matrix/search?depCity=${encodeURIComponent(f.origin)}&arrCity=${encodeURIComponent(arr)}&depDate=${encodeURIComponent(f.depDateForLinks)}`;
              return (
                <article
                  key={f.origin}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedOrigin(f.origin)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedOrigin(f.origin);
                    }
                  }}
                  className={`flex flex-col rounded-3xl bg-white p-5 text-left shadow-sm ring-1 transition ${
                    active
                      ? "ring-[#0071e3]/35 shadow-md"
                      : "ring-black/5 hover:ring-black/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                        {f.origin} → 湾区 · 已选 {f.destination}
                      </p>
                      <p className="mt-1 text-base font-semibold text-zinc-950">
                        {f.originLabel}出发
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        SJC{" "}
                        {f.compareSjcPrice != null
                          ? `$${f.compareSjcPrice}（${f.compareSjcAirline ?? "—"}）`
                          : "无数据"}{" "}
                        · SFO{" "}
                        {f.compareSfoPrice != null
                          ? `$${f.compareSfoPrice}（${f.compareSfoAirline ?? "—"}）`
                          : "无数据"}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${tierStyles(f.decision.tier)}`}
                    >
                      {f.decision.insufficientHistory ? "📊 数据收集中" : f.decision.label}
                    </span>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-4xl font-semibold tracking-tight text-zinc-950">
                        <span className="text-xl font-medium text-zinc-500">$</span>
                        {Math.round(f.price)}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                        数据来自 Aviasales，可能存在 1–2
                        小时延迟，请点击下方「去哪儿」核实最终价。
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        {f.decision.insufficientHistory ? (
                          <>历史样本不足 3 条时，波动与推荐仍按数据库规则保守计算；图表已合并模拟补点。</>
                        ) : (
                          <>
                            波动指数（相对历史 MIN 基准）{f.decision.volatilityIndex}% · 相对历史最低价{" "}
                            <span
                              className={
                                f.decision.dropVsBaselinePercent >= 5
                                  ? "font-medium text-emerald-700"
                                  : "font-medium text-zinc-700"
                              }
                            >
                              {f.decision.dropVsBaselinePercent >= 0 ? "↓" : "↑"}
                              {Math.abs(f.decision.dropVsBaselinePercent)}%
                            </span>
                            {f.decision.baselineMin > 0 && (
                              <span className="text-zinc-400">
                                {" "}
                                · 历史底价 ${Math.round(f.decision.baselineMin)}
                              </span>
                            )}
                          </>
                        )}
                      </p>
                    </div>
                    <div className="text-right text-xs text-zinc-500">
                      <div className="inline-flex items-center gap-1 text-zinc-700">
                        <Plane className="size-3.5" />
                        <span className="font-medium">{f.airline}</span>
                      </div>
                      <p className="mt-1 max-w-[9rem] text-[11px] leading-snug">
                        {f.transferSummary}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <a
                      href={qunar}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-zinc-950 px-3 py-2.5 text-xs font-medium text-white transition hover:bg-zinc-800"
                    >
                      去哪儿核实
                      <ExternalLink className="size-3.5 opacity-80" />
                    </a>
                    <a
                      href={ctrip}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-2.5 text-xs font-medium text-zinc-900 ring-1 ring-black/10 transition hover:bg-zinc-50"
                    >
                      去携程比价
                      <ExternalLink className="size-3.5 opacity-70" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
          {!loading && (data?.flights.length ?? 0) === 0 && !err && (
            <p className="text-sm text-zinc-500">未返回任何航线，请检查 Token 或稍后重试。</p>
          )}
        </section>
      </main>
    </div>
  );
}
