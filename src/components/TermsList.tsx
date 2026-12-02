import { TERMS, TERMS_INTRO } from "@/lib/terms";

export default function TermsList({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "space-y-4 text-sm leading-relaxed" : "space-y-6"}>
      <p className={compact ? "text-muted" : "mt-2"}>{TERMS_INTRO}</p>
      <ol className={compact ? "space-y-4 text-sm leading-relaxed" : "space-y-6"}>
        {TERMS.map((t, i) => (
          <li key={t.title}>
            <h3 className={compact ? "font-semibold" : "font-serif text-2xl"}>{i + 1}. {t.title}</h3>
            {t.body.map((para, j) => (
              <p
                key={j}
                className={`${compact ? "mt-1 text-muted" : "mt-2"} ${para.startsWith("•") ? "pl-4" : ""}`}
              >
                {para}
              </p>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
