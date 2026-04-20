import { mergeDisplayChartPoints, toChartRowsWithTime } from "@/lib/chart-display";
import { evaluateFlightDecision } from "@/lib/flight-decision";
import {
  FLIGHT_PRICES_TABLE,
  insertPriceSnapshots,
  isMissingFlightPricesTableError,
  loadRouteHistory,
  type PriceSnapshotInsert,
} from "@/lib/flight-price-store";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const BAY_DESTINATIONS = ["SJC", "SFO"] as const;
const ORIGINS = ["BJS", "SHA", "HKG", "NRT", "ICN", "TPE"] as const;

const ORIGIN_LABELS: Record<string, string> = {
  BJS: "北京",
  SHA: "上海",
  HKG: "香港",
  NRT: "东京",
  ICN: "首尔",
  TPE: "台北",
};

const DEST_LABELS: Record<string, string> = {
  SJC: "圣何塞 SJC",
  SFO: "旧金山 SFO",
};

type CheapSlot = {
  price?: number;
  value?: number;
  airline?: string;
  flight_number?: number;
  departure_at?: string;
  return_at?: string;
  expires_at?: string;
  number_of_changes?: number;
  transfers?: number;
};

type CheapApiPayload = {
  success?: boolean;
  data?: Record<string, Record<string, CheapSlot>>;
  currency?: string;
  error?: string | null;
};

type LiveLeg = {
  destination: string;
  price: number;
  currency: string;
  airline: string;
  departureAt: string;
  returnAt?: string;
  transferSummary: string;
  slot: CheapSlot;
};

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function pickCheapestAcrossSlots(
  data: Record<string, Record<string, CheapSlot>> | undefined,
  destination: string,
): { slot: CheapSlot; matchedDestKey: string } | null {
  if (!data || typeof data !== "object") return null;
  const destUpper = destination.toUpperCase();
  let destKey = Object.keys(data).find((k) => k.toUpperCase() === destUpper);
  if (!destKey && Object.keys(data).length === 1) {
    destKey = Object.keys(data)[0];
  }
  if (!destKey) return null;
  const bucket = data[destKey];
  if (!bucket || typeof bucket !== "object") return null;

  let best: { price: number; slot: CheapSlot } | null = null;
  for (const slot of Object.values(bucket)) {
    if (!slot || typeof slot !== "object") continue;
    const price = num(slot.price) ?? num(slot.value);
    if (price == null) continue;
    if (!best || price < best.price) {
      best = { price, slot };
    }
  }
  return best ? { slot: best.slot, matchedDestKey: destKey } : null;
}

function transferDescription(slot: CheapSlot): string {
  const changes =
    num(slot.number_of_changes) ?? num(slot.transfers) ?? undefined;
  if (changes === 0) return "直飞优先方案";
  if (changes === 1) return "1 次中转";
  if (changes === 2) return "2 次中转";
  if (typeof changes === "number") return `${changes} 次中转`;
  return "含中转 / 多方案择优（以核价为准）";
}

function departureDateForLinks(departureAt?: string): string {
  if (!departureAt) {
    return new Date().toISOString().slice(0, 10);
  }
  const iso = departureAt.includes("T")
    ? departureAt.slice(0, 10)
    : departureAt.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date().toISOString().slice(0, 10);
}

async function fetchCheapPayload(
  origin: string,
  destination: string,
  token: string,
  departMonth: string,
): Promise<CheapApiPayload | null> {
  const base = "https://api.travelpayouts.com/v1/prices/cheap";
  const qs = new URLSearchParams({
    origin,
    destination,
    currency: "usd",
    token,
    market: "us",
    depart_date: departMonth,
  });
  const res = await fetch(`${base}?${qs.toString()}`, {
    headers: { "Accept-Encoding": "gzip, deflate" },
    next: { revalidate: 0 },
  });
  if (!res.ok) return null;
  return (await res.json()) as CheapApiPayload;
}

async function fetchBestLiveLeg(
  origin: string,
  destination: string,
  token: string,
  tryMonths: string[],
): Promise<LiveLeg | null> {
  let payload: CheapApiPayload | null = null;
  let picked: ReturnType<typeof pickCheapestAcrossSlots> = null;
  for (const m of tryMonths) {
    const p = await fetchCheapPayload(origin, destination, token, m);
    const cand = pickCheapestAcrossSlots(p?.data, destination);
    if (p?.success && cand) {
      payload = p;
      picked = cand;
      break;
    }
    if (p?.success) payload = p;
  }
  if (!picked || !payload?.success) return null;
  const { slot } = picked;
  const price = num(slot.price) ?? num(slot.value);
  if (price == null) return null;
  return {
    destination,
    price,
    currency: payload.currency ?? "usd",
    airline: String(slot.airline ?? "—"),
    departureAt: String(slot.departure_at ?? ""),
    returnAt: slot.return_at ? String(slot.return_at) : undefined,
    transferSummary: transferDescription(slot),
    slot,
  };
}

function parseDepartureForDb(iso?: string): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

async function buildFlightsResponse(token: string): Promise<Response> {
  const now = new Date();
  const tryMonths = [
    `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`,
    `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 2).padStart(2, "0")}`,
  ];

  const matrix = await Promise.all(
    ORIGINS.flatMap((origin) =>
      BAY_DESTINATIONS.map(async (destination) => ({
        origin,
        destination,
        leg: await fetchBestLiveLeg(origin, destination, token, tryMonths),
      })),
    ),
  );

  const byOrigin = new Map<
    string,
    { SJC: LiveLeg | null; SFO: LiveLeg | null }
  >();
  for (const o of ORIGINS) {
    byOrigin.set(o, { SJC: null, SFO: null });
  }
  for (const cell of matrix) {
    const bucket = byOrigin.get(cell.origin);
    if (!bucket || !cell.leg) continue;
    if (cell.destination === "SJC") bucket.SJC = cell.leg;
    if (cell.destination === "SFO") bucket.SFO = cell.leg;
  }

  let persistError: string | null = null;
  if (isSupabaseConfigured()) {
    const snaps: PriceSnapshotInsert[] = [];
    for (const origin of ORIGINS) {
      const legs = byOrigin.get(origin)!;
      for (const dest of BAY_DESTINATIONS) {
        const leg = legs[dest];
        if (!leg) continue;
        snaps.push({
          origin,
          destination: dest,
          price: leg.price,
          currency: leg.currency,
          airline: leg.airline,
          departure_at: parseDepartureForDb(leg.departureAt),
          transfer_summary: leg.transferSummary,
        });
      }
    }
    const ins = await insertPriceSnapshots(snaps);
    if (!ins.ok) {
      persistError = isMissingFlightPricesTableError(ins.error)
        ? `无法写入表「${FLIGHT_PRICES_TABLE}」：数据库中可能尚未创建该表。请在 Supabase SQL Editor 中执行项目内文件 supabase/flight_prices.sql 后重试。PostgREST 提示：${ins.error}`
        : `写入 Supabase 失败：${ins.error}`;
    }
  }

  type OutFlight = {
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
    /** 仅含数据库真实记录 */
    historyChartPoints: { label: string; price: number }[];
    /** 用于图表：真实不足 3 条时合并模拟补点 */
    displayChartPoints: { label: string; price: number }[];
    displayChartUsesSimulation: boolean;
    decision: ReturnType<typeof evaluateFlightDecision>;
  };

  const rows: OutFlight[] = [];

  for (const origin of ORIGINS) {
    const legs = byOrigin.get(origin)!;
    const sjc = legs.SJC;
    const sfo = legs.SFO;
    if (!sjc && !sfo) continue;

    let chosen: LiveLeg;
    let chosenCode: string;
    if (sjc && sfo) {
      if (sfo.price < sjc.price) {
        chosen = sfo;
        chosenCode = "SFO";
      } else {
        chosen = sjc;
        chosenCode = "SJC";
      }
    } else {
      chosen = (sjc ?? sfo)!;
      chosenCode = chosen.destination;
    }

    const { rows: histRows, count: historyCount, databaseMin } =
      await loadRouteHistory(origin, chosenCode);
    const historicalPrices = histRows.map((r) => r.price);
    const decision = evaluateFlightDecision(
      chosen.price,
      historicalPrices,
      databaseMin,
    );

    const seedKey = `${origin}|${chosenCode}|${chosen.airline}|${chosen.departureAt}`;
    const { points: displayChartPoints, usesSimulation: displayChartUsesSimulation } =
      mergeDisplayChartPoints(histRows, chosen.price, seedKey);

    rows.push({
      origin,
      originLabel: ORIGIN_LABELS[origin] ?? origin,
      destination: chosenCode,
      destinationLabel: DEST_LABELS[chosenCode] ?? chosenCode,
      price: chosen.price,
      currency: chosen.currency,
      airline: chosen.airline,
      departureAt: chosen.departureAt,
      returnAt: chosen.returnAt,
      transferSummary: chosen.transferSummary,
      depDateForLinks: departureDateForLinks(chosen.departureAt),
      compareSjcPrice: sjc ? Math.round(sjc.price) : null,
      compareSfoPrice: sfo ? Math.round(sfo.price) : null,
      compareSjcAirline: sjc ? sjc.airline : null,
      compareSfoAirline: sfo ? sfo.airline : null,
      historyCount,
      historyCollecting: historyCount < 3,
      historyChartPoints: toChartRowsWithTime(histRows).map(({ label, price }) => ({
        label,
        price,
      })),
      displayChartPoints,
      displayChartUsesSimulation,
      decision,
    });
  }

  rows.sort((a, b) => a.price - b.price);

  const best = rows[0];
  const heroSubtitle = best
    ? `${best.originLabel}飞湾区 · 落地 ${best.destination} 更省 · ${best.transferSummary} · 参考 $${Math.round(best.price)}（对比 SJC $${best.compareSjcPrice ?? "—"} / SFO $${best.compareSfoPrice ?? "—"}）`
    : "暂未获取到湾区（SJC/SFO）有效缓存底价，请稍后重试或检查 Token。";

  return Response.json({
    ok: true,
    supabaseConfigured: isSupabaseConfigured(),
    persistError,
    updatedAt: new Date().toISOString(),
    bayDestinations: [...BAY_DESTINATIONS],
    origins: [...ORIGINS],
    hero: {
      title: best ? "到达湾区的最省钱方案（缓存参考）" : "湾区比价扫描",
      subtitle: heroSubtitle,
      highlightPrice: best ? Math.round(best.price) : null,
      highlightOriginLabel: best?.originLabel ?? null,
      highlightDestination: best?.destination ?? null,
    },
    flights: rows,
  });
}

export async function GET() {
  const token = process.env.NEXT_PUBLIC_TRAVELPAYOUTS_TOKEN?.trim();
  if (!token) {
    return Response.json(
      {
        ok: false,
        error:
          "缺少环境变量 NEXT_PUBLIC_TRAVELPAYOUTS_TOKEN，请在 .env.local 中配置 Travelpayouts API Token。",
      },
      { status: 500 },
    );
  }
  return buildFlightsResponse(token);
}

export async function POST() {
  const token = process.env.NEXT_PUBLIC_TRAVELPAYOUTS_TOKEN?.trim();
  if (!token) {
    return Response.json(
      {
        ok: false,
        error:
          "缺少环境变量 NEXT_PUBLIC_TRAVELPAYOUTS_TOKEN，请在 .env.local 中配置 Travelpayouts API Token。",
      },
      { status: 500 },
    );
  }
  return buildFlightsResponse(token);
}
