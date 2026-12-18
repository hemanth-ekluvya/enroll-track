import { useState } from "react";
import { toast } from "sonner";
import { FileDown, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Downloads a server-generated report (cookie auth rides the same-origin fetch). */
export async function downloadReport(params: Record<string, string>, format: "xlsx" | "csv" | "pdf") {
  const sp = new URLSearchParams({ ...params, format });
  for (const [k, v] of [...sp.entries()]) if (!v) sp.delete(k);
  const res = await fetch(`/api/reports/export?${sp.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error((body && typeof body.detail === "string" && body.detail) || `Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const match = /filename="([^"]+)"/.exec(cd);
  const name = match?.[1] ?? `report.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export default function ExportButtons({ params, testid = "export" }: { params: Record<string, string>; testid?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (format: "xlsx" | "csv" | "pdf") => {
    setBusy(format);
    try {
      const name = await downloadReport(params, format);
      toast.success(`Downloaded ${name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };
  const items = [
    { f: "xlsx" as const, label: "Excel", icon: FileSpreadsheet },
    { f: "csv" as const, label: "CSV", icon: FileDown },
    { f: "pdf" as const, label: "PDF", icon: FileText },
  ];
  return (
    <div className="flex items-center gap-2">
      {items.map(({ f, label, icon: Icon }) => (
        <Button key={f} variant="outline" size="sm" onClick={() => void run(f)} disabled={busy !== null} data-testid={`${testid}-${f}-button`}>
          {busy === f ? <Loader2 className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />} {label}
        </Button>
      ))}
    </div>
  );
}
