import { Sparkles } from "lucide-react";

export default function Brand({ compact = false }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <span className="brand-mark"><Sparkles size={17} strokeWidth={2.5} /></span>
      {!compact && <span className="brand-name">yearly<span>.</span></span>}
    </div>
  );
}
