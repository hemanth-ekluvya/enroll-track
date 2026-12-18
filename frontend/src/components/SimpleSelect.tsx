import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
}

/** Thin Select wrapper with value→label mapping. Use ALL ("__all__") as a sentinel for "no filter". */
export const ALL = "__all__";

export function SimpleSelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  testid,
  className,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder?: string;
  testid: string;
  className?: string;
  disabled?: boolean;
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select value={value || null} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger data-testid={testid} className={cn("w-full h-10 bg-white", className)}>
        <SelectValue placeholder={placeholder}>
          {(v: string | null) => (v ? labels[v] ?? v : <span className="text-muted-foreground">{placeholder}</span>)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} data-testid={`${testid}-option-${o.value}`}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
