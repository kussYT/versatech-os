import type { CSSProperties } from "react";
import type { FinanceRingSnapshot } from "@/lib/dashboard/finance-ring";
import { formatMoney } from "@/lib/crm/form-data";

type HomeFinanceRingProps = {
  snapshot: FinanceRingSnapshot;
  paymentHint?: { overdueCount: number; href: string } | null;
};

const SIZE = 112;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function HomeFinanceRing({ snapshot, paymentHint = null }: HomeFinanceRingProps) {
  const hasRatio = snapshot.progress !== null;
  const progress = snapshot.progress ?? 0;
  const offset = CIRCUMFERENCE * (1 - progress);
  const percentLabel = hasRatio ? `${Math.round(progress * 100)} %` : "—";

  const progressStyle = {
    "--vos-ring-circumference": CIRCUMFERENCE,
    "--vos-ring-offset": offset,
  } as CSSProperties;

  return (
    <div className="vos-finance-ring" data-testid="home-finance-ring">
      <div className="vos-finance-ring__visual">
        <svg
          className="vos-finance-ring__svg"
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={
            hasRatio
              ? `Encaissement ${percentLabel} du montant signé`
              : "Encaissement indisponible — aucun montant signé"
          }
        >
          <circle
            className="vos-finance-ring__track"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
          />
          {hasRatio ? (
            <circle
              className="vos-finance-ring__progress"
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              style={progressStyle}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          ) : null}
        </svg>
        <div className="vos-finance-ring__center">
          <span className="vos-finance-ring__percent">{percentLabel}</span>
          <span className="vos-finance-ring__percent-label">
            {hasRatio ? "encaissé" : "signé absent"}
          </span>
        </div>
      </div>

      <dl className="vos-finance-ring__stats">
        <div>
          <dt>Encaissé</dt>
          <dd>{formatMoney(snapshot.collectedLabel)}</dd>
        </div>
        <div>
          <dt>Signé</dt>
          <dd>{formatMoney(snapshot.signedLabel)}</dd>
        </div>
        <div>
          <dt>Reste à encaisser</dt>
          <dd>{formatMoney(snapshot.remainingLabel)}</dd>
        </div>
        {paymentHint && paymentHint.overdueCount > 0 ? (
          <div className="vos-finance-ring__action">
            <dt>Prochaine action</dt>
            <dd>
              <a href={paymentHint.href} className="vos-finance-ring__link">
                {paymentHint.overdueCount} paiement
                {paymentHint.overdueCount > 1 ? "s" : ""} en retard — relancer
              </a>
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
