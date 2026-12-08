// Label — shadcn-style form label.
import type { LabelHTMLAttributes } from "react";
import type { ReactNode } from "react";

export function Label({
  className = "",
  htmlFor,
  children,
}: LabelHTMLAttributes<HTMLLabelElement> & { children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className={`mb-1 block text-sm font-medium ${className}`}>
      {children}
    </label>
  );
}

export default Label;
