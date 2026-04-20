import { getSupabaseAdmin } from "@/lib/supabase";

export const FLIGHT_PRICES_TABLE = "flight_prices";

export type PriceObservationRow = {
  price: number;
  created_at: string;
};

export async function loadRouteHistory(
  origin: string,
  destination: string,
): Promise<{
  rows: PriceObservationRow[];
  count: number;
  databaseMin: number | null;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) return { rows: [], count: 0, databaseMin: null };

  const { data, error } = await sb
    .from(FLIGHT_PRICES_TABLE)
    .select("price, created_at")
    .eq("origin", origin)
    .eq("destination", destination)
    .order("created_at", { ascending: true });

  if (error || !data) return { rows: [], count: 0, databaseMin: null };

  const rows: PriceObservationRow[] = data.map((d) => ({
    price: Number(d.price),
    created_at: String(d.created_at),
  }));
  const prices = rows.map((r) => r.price).filter((p) => Number.isFinite(p));
  const count = prices.length;
  const databaseMin = count ? Math.min(...prices) : null;
  return { rows, count, databaseMin };
}

export type PriceSnapshotInsert = {
  origin: string;
  destination: string;
  price: number;
  currency: string;
  airline: string;
  departure_at: string | null;
  transfer_summary: string | null;
};

export function isMissingFlightPricesTableError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes("flight_prices") &&
    (m.includes("could not find the table") ||
      m.includes("schema cache") ||
      m.includes("does not exist") ||
      m.includes("relation") ||
      m.includes("pgrst205"))
  );
}

export async function insertPriceSnapshots(
  snaps: PriceSnapshotInsert[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { ok: false, error: "未配置 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY。" };
  }
  if (snaps.length === 0) return { ok: true };
  const { error } = await sb.from(FLIGHT_PRICES_TABLE).insert(snaps);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
