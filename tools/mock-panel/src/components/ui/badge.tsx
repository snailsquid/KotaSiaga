import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeStyles = cva(
  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none transition-colors",
  {
    variants: {
      variant: {
        neutral: "border-slate-700 bg-slate-800/80 text-slate-300",
        ok: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
        warn: "border-amber-500/40 bg-amber-500/15 text-amber-300",
        danger: "border-rose-500/40 bg-rose-500/15 text-rose-300",
        info: "border-sky-500/40 bg-sky-500/15 text-sky-300",
        violet: "border-violet-500/40 bg-violet-500/15 text-violet-300",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeStyles> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeStyles({ variant }), className)} {...props} />;
}
