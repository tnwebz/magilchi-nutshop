"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "clay-btn inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-b from-brand-brown-light to-brand-brown text-bg-main hover:brightness-110 border border-white/10",
        primary: "bg-gradient-to-b from-olive-light to-olive text-white hover:brightness-105 border border-white/15",
        destructive: "bg-gradient-to-b from-red-500 to-status-error text-white hover:brightness-105 border border-white/15",
        outline: "border border-white/80 bg-gradient-to-b from-[#fffefb] to-[#f4efe6] text-text-primary hover:from-white hover:to-[#f8f4ed]",
        secondary: "border border-white/60 bg-gradient-to-b from-[#f5f0e7] to-[#e6dfd2] text-text-primary hover:brightness-[1.02]",
        ghost: "shadow-none text-text-primary hover:bg-bg-secondary/70 hover:shadow-[var(--clay-shadow-sm)]",
        link: "shadow-none text-olive underline-offset-4 hover:underline hover:transform-none hover:shadow-none",
        success: "bg-gradient-to-b from-emerald-600 to-status-success text-white hover:brightness-105 border border-white/15",
        warning: "bg-gradient-to-b from-amber-500 to-status-warning text-white hover:brightness-105 border border-white/15",
      },
      size: {
        default: "h-10 px-4 py-2 rounded-xl",
        sm: "h-8 px-3 text-xs rounded-lg",
        lg: "h-11 px-6 rounded-2xl",
        xl: "h-14 px-8 text-base rounded-2xl",
        icon: "h-10 w-10 rounded-xl",
        "icon-sm": "h-8 w-8 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {children}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
