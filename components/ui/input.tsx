import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "clay-inset flex h-10 w-full rounded-xl px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted transition-all duration-200",
          "focus:outline-none focus:ring-2 focus:ring-olive/60 focus:ring-offset-1 focus:bg-[#fffefb]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
