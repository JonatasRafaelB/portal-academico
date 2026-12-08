// Checkbox — shadcn-style checkbox built on a native <input type="checkbox">
// (no Radix dependency).
import type { InputHTMLAttributes } from "react";

export function Checkbox({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="checkbox"
      className={`h-4 w-4 cursor-pointer rounded border border-border bg-input accent-primary ${className}`}
      {...props}
    />
  );
}

export default Checkbox;
