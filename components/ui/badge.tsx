import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-[var(--clay-shadow-sm)] border border-white/60 transition-transform duration-200 hover:-translate-y-0.5",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-b from-brand-brown-light to-brand-brown text-bg-main border-white/10",
        secondary: "bg-gradient-to-b from-[#faf7f2] to-[#ece6db] text-text-secondary",
        success: "bg-gradient-to-b from-[#f0faf5] to-status-success-bg text-status-success",
        warning: "bg-gradient-to-b from-[#fdf8ec] to-status-warning-bg text-status-warning",
        error: "bg-gradient-to-b from-[#fdf0f0] to-status-error-bg text-status-error",
        outline: "bg-bg-card/80 text-text-secondary",
        olive: "bg-gradient-to-b from-olive-light to-olive text-white border-white/15",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
