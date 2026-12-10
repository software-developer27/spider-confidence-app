/** Single choice, shown as a row of buttons. Used for place and stop reasons. */
export function ChoiceRow<T extends string>({
  label, value, options, onChange, columns = 2,
}: { label: string; value: T | null; options: Array<{ id: T; label: string }>; onChange(v: T): void; columns?: 1 | 2 }) {
  return (
    <fieldset className="border-0 p-0 m-0 space-y-2">
      <legend className="font-medium mb-2">{label}</legend>
      <div className={`grid gap-2 ${columns === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {options.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id} type="button" aria-pressed={on} onClick={() => onChange(o.id)}
              className={`min-h-tap rounded-xl border-2 px-3 py-2 text-left ${on ? "border-accent bg-accent-soft font-medium" : "border-edge bg-card hover:border-accent"}`}
            >
              <span aria-hidden className="mr-2">{on ? "●" : "○"}</span>{o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Several choices at once, shown as tick boxes. Used for helpers. */
export function CheckList<T extends string>({
  label, values, options, onChange,
}: { label: string; values: T[]; options: Array<{ id: T; label: string }>; onChange(v: T[]): void }) {
  return (
    <fieldset className="border-0 p-0 m-0 space-y-2">
      <legend className="font-medium mb-2">{label}</legend>
      {options.map((o) => {
        const on = values.includes(o.id);
        return (
          <label key={o.id} className={`flex min-h-tap items-center gap-3 rounded-xl border-2 px-3 py-2 cursor-pointer ${on ? "border-accent bg-accent-soft" : "border-edge bg-card"}`}>
            <input
              type="checkbox" checked={on} className="h-5 w-5 accent-[var(--accent)]"
              onChange={() => onChange(on ? values.filter((v) => v !== o.id) : [...values, o.id])}
            />
            <span>{o.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
