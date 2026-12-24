export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean; band?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-2">
          <span
            aria-hidden
            className={i.band ? "h-3 w-4 rounded-sm opacity-25" : "w-4 border-t-2"}
            style={i.band ? { background: i.color } : { borderColor: i.color, borderStyle: i.dashed ? "dashed" : "solid" }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
