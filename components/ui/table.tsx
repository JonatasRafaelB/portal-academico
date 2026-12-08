// Table — shadcn-style data table.
import type { ReactNode } from "react";

export function Table({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`overflow-x-auto rounded-md border border-border ${className}`}>
      <table className="w-full text-sm">
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ children }: { children: ReactNode }) {
  return <thead className="border-b border-border">{children}</thead>;
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody className="[&>tr:first-child]:border-0">{children}</tbody>;
}

export function TableRow({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <tr className={`border-b border-border transition-colors hover:bg-muted ${className}`}>
      {children}
    </tr>
  );
}

export function TableHeaderCell({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <th scope="col" className={`whitespace-nowrap px-4 py-2 text-left text-sm font-medium ${className}`}>
      {children}
    </th>
  );
}

export function TableCell({ className = "", children }: { className?: string; children: ReactNode }) {
  return <td className={`px-4 py-2 text-sm ${className}`}>{children}</td>;
}

export default Table;
