// Select — shadcn-style select built on a native <select> (no Radix dependency).
import type { SelectHTMLAttributes } from "react";

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-md border border-border bg-input px-3 py-2 text-sm text-input-foreground outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring ${className}`}
      {...props}
    />
  );
}

export default Select;
