"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ChartPoint = { label: string; price: number };

export function FlightPriceChart({
  points,
  currency,
}: {
  points: ChartPoint[];
  currency: string;
}) {
  const data = useMemo(() => points, [points]);

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="fillPrice" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0071e3" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#0071e3" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 6" stroke="#0000000d" vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#86868b", fontSize: 10 }}
            interval="preserveStartEnd"
            dy={6}
          />
          <YAxis
            width={44}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#86868b", fontSize: 11 }}
            tickFormatter={(v) => `$${v}`}
          />
          <Tooltip
            cursor={{ stroke: "#00000014" }}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid rgba(0,0,0,0.06)",
              boxShadow: "0 8px 30px rgba(0,0,0,0.08)",
            }}
            formatter={(value) => {
              const v = typeof value === "number" ? value : Number(value);
              const text = Number.isFinite(v) ? `$${v}` : "—";
              return [text, `存档价 (${currency.toUpperCase()})`];
            }}
            labelFormatter={(l) => `${l}`}
          />
          <Area
            type="monotone"
            dataKey="price"
            stroke="#0071e3"
            strokeWidth={2.2}
            fill="url(#fillPrice)"
            dot={{ r: 3, strokeWidth: 0, fill: "#0071e3" }}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
