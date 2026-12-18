import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STATUS_HEX } from "@/lib/constants";
import type { MonthlyPoint, NameCount, NameValue } from "@/lib/types";

const AXIS = { fontSize: 12, fill: "#64748B" };

export function MonthlyTrendChart({ data, testid }: { data: MonthlyPoint[]; testid: string }) {
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="leads" name="Leads generated" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="conversions" name="Admissions (initial paid)" stroke="#16A34A" strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusPieChart({ data, testid }: { data: NameCount[]; testid: string }) {
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No leads yet.</p>;
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="count" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
            {data.map((d) => (
              <Cell key={d.name} fill={STATUS_HEX[d.name] ?? "#94A3B8"} />
            ))}
          </Pie>
          <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LeadsAdmissionsBar({ data, testid, height = 256 }: { data: NameValue[]; testid: string; height?: number }) {
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No data yet.</p>;
  const short = data.map((d) => ({ ...d, short: d.name.replace(/^Educare\s+/, "").slice(0, 22) }));
  return (
    <div style={{ height }} data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={short} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="short" tick={{ ...AXIS, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }}
            labelFormatter={(label: string) => label}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="leads" name="Leads" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
          <Bar dataKey="admissions" name="Admissions" fill="#16A34A" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProBarChart({
  data,
  testid,
}: {
  data: { pro_name: string; total_leads: number; final_admissions: number; initial_payments: number }[];
  testid: string;
}) {
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No PROs in scope.</p>;
  const rows = data.map((d) => ({ name: d.pro_name.split(" ")[0], Leads: d.total_leads, "Initial paid": d.initial_payments, Admissions: d.final_admissions }));
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Leads" fill="#93C5FD" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Initial paid" fill="#F59E0B" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Admissions" fill="#16A34A" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModeBarChart({ data, testid }: { data: NameCount[]; testid: string }) {
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No payments yet.</p>;
  return (
    <div className="h-56" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={AXIS} axisLine={false} tickLine={false} width={96} />
          <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid #E2E8F0", fontSize: 12 }} />
          <Bar dataKey="count" name="Payments" fill="#2563EB" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
