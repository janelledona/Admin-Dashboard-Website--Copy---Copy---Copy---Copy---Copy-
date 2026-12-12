import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { OrgKey } from "@/types/erp";

export interface DailySeriesPoint {
  date: string;
  label: string;
  revenue: number;
  profit: number;
}

export interface OrgRevenuePoint {
  orgKey: OrgKey;
  shortLabel: string;
  color: string;
  revenue: number;
}

export default function OverviewCharts({
  dailySeries,
  orgRevenue,
  scopeLabel,
}: {
  dailySeries: DailySeriesPoint[];
  orgRevenue: OrgRevenuePoint[];
  scopeLabel: string;
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div
        className="xl:col-span-2 rounded-2xl p-5"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-center justify-between mb-4">
          <span className="font-semibold text-sm text-white">
            Daily Revenue &amp; Profit ({scopeLabel})
          </span>
        </div>
        {dailySeries.length === 0 ? (
          <div
            className="h-[210px] flex items-center justify-center text-xs"
            style={{ color: "#8888aa" }}
          >
            No orders in this date range yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={210}>
            <LineChart data={dailySeries}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#2e2e4a"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: "#8888aa", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#8888aa", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `₱${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
              />
              <Tooltip
                contentStyle={{
                  background: "#13131f",
                  border: "1px solid #2e2e4a",
                  borderRadius: 10,
                  color: "#e8e8f0",
                  fontSize: 12,
                }}
                cursor={{ stroke: "#8b5cf6", strokeWidth: 1 }}
                formatter={(v, name) => [
                  `₱${Number(v).toLocaleString()}`,
                  String(name),
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: "#8888aa" }} />
              <Line
                type="monotone"
                dataKey="revenue"
                name="Revenue"
                stroke="#8b5cf6"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="profit"
                name="Actual Profit"
                stroke="#34d399"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div
        className="rounded-2xl p-5"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="font-semibold text-sm text-white mb-4">
          Revenue by Organization
        </div>
        <ResponsiveContainer width="100%" height={210}>
          <BarChart data={orgRevenue} barSize={28} layout="vertical">
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#2e2e4a"
              horizontal={false}
            />
            <XAxis
              type="number"
              tick={{ fill: "#8888aa", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `₱${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
            />
            <YAxis
              type="category"
              dataKey="shortLabel"
              tick={{ fill: "#8888aa", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={130}
            />
            <Tooltip
              contentStyle={{
                background: "#13131f",
                border: "1px solid #2e2e4a",
                borderRadius: 10,
                color: "#e8e8f0",
                fontSize: 12,
              }}
              formatter={(v) => [`₱${Number(v).toLocaleString()}`, "Revenue"]}
            />
            <Bar dataKey="revenue" radius={[0, 6, 6, 0]}>
              {orgRevenue.map((d) => (
                <Cell key={d.orgKey} fill={d.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
