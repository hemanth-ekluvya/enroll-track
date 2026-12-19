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
import { useTheme } from "@/lib/theme";
import type { MonthlyPoint, NameCount, NameValue } from "@/lib/types";

// Palette colours per theme. Recharts draws SVG with literal colours, so charts re-render on theme change.
const CHART = {
  light: { axis: "#929BB2", grid: "#ECEFF6", card: "#FFFFFF", border: "#E0E5F0", text: "#141C33", royal: "#1D3FAE", leadBar: "#D2D9E8", green: "#1F9254", amber: "#F5A524" },
  dark: { axis: "#6B7796", grid: "#172240", card: "#0F1830", border: "#1E2A4A", text: "#E8EDF8", royal: "#4F72F0", leadBar: "#26365F", green: "#4ADE80", amber: "#F5A524" },
};

function useChart() {
  const c = CHART[useTheme()];
  return {
    c,
    axis: { fontSize: 12, fill: c.axis },
    tip: { borderRadius: 10, border: `1px solid ${c.border}`, background: c.card, color: c.text, fontSize: 12 },
  };
}

export function MonthlyTrendChart({ data, testid }: { data: MonthlyPoint[]; testid: string }) {
  const ch = useChart();
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ch.c.grid} vertical={false} />
          <XAxis dataKey="label" tick={ch.axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={ch.axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={ch.tip} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="leads" name="Leads generated" stroke={ch.c.royal} strokeWidth={2.5} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="conversions" name="Admissions (initial paid)" stroke={ch.c.green} strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusPieChart({ data, testid }: { data: NameCount[]; testid: string }) {
  const ch = useChart();
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No leads yet.</p>;
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="count" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
            {data.map((d) => (
              <Cell key={d.name} fill={STATUS_HEX[d.name] ?? ch.c.axis} />
            ))}
          </Pie>
          <Tooltip contentStyle={ch.tip} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LeadsAdmissionsBar({ data, testid, height = 256 }: { data: NameValue[]; testid: string; height?: number }) {
  const ch = useChart();
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No data yet.</p>;
  const short = data.map((d) => ({ ...d, short: d.name.replace(/^Educare\s+/, "").slice(0, 22) }));
  return (
    <div style={{ height }} data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={short} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ch.c.grid} vertical={false} />
          <XAxis dataKey="short" tick={{ ...ch.axis, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={ch.axis} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={ch.tip}
            labelFormatter={(label: string) => label}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="leads" name="Leads" fill={ch.c.leadBar} radius={[4, 4, 0, 0]} />
          <Bar dataKey="admissions" name="Admissions" fill={ch.c.royal} radius={[4, 4, 0, 0]} />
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
  const ch = useChart();
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No PROs in scope.</p>;
  const rows = data.map((d) => ({ name: d.pro_name.split(" ")[0], Leads: d.total_leads, "Initial paid": d.initial_payments, Admissions: d.final_admissions }));
  return (
    <div className="h-64" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ch.c.grid} vertical={false} />
          <XAxis dataKey="name" tick={ch.axis} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={ch.axis} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={ch.tip} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Leads" fill={ch.c.leadBar} radius={[4, 4, 0, 0]} />
          <Bar dataKey="Initial paid" fill={ch.c.amber} radius={[4, 4, 0, 0]} />
          <Bar dataKey="Admissions" fill={ch.c.royal} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModeBarChart({ data, testid }: { data: NameCount[]; testid: string }) {
  const ch = useChart();
  if (!data.length) return <p className="text-sm text-slate-500 py-16 text-center">No payments yet.</p>;
  return (
    <div className="h-56" data-testid={testid}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ch.c.grid} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={ch.axis} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={ch.axis} axisLine={false} tickLine={false} width={96} />
          <Tooltip contentStyle={ch.tip} />
          <Bar dataKey="count" name="Payments" fill={ch.c.royal} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
