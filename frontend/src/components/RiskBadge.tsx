import type { ComponentRisk } from "../types";

export function RiskBadge({ risk }: { risk?: ComponentRisk }) {
  if (!risk) {
    return <span className="risk-badge risk-pending">Pending</span>;
  }
  return (
    <span className={`risk-badge risk-${risk.riskLevel}`}>
      <span className="risk-dot" />
      {risk.riskLevel} risk
    </span>
  );
}
