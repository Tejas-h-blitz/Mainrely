import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      className={`brand ${light ? "brand-light" : ""}`}
      to="/"
      aria-label="Mainrely home"
    >
      <span className="brand-mark">
        <ShieldCheck size={19} strokeWidth={2.2} />
      </span>
      <span>Mainrely</span>
    </Link>
  );
}
