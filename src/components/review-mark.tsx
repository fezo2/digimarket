import { Icon } from "./icons";

// A review's verdict as a thumb icon (green up / red down) instead of emoji,
// which render differently on every system.
export function ReviewMark({ positive, className = "h-4 w-4" }: { positive: boolean; className?: string }) {
  return (
    <Icon
      name={positive ? "thumb" : "thumbDown"}
      className={`inline-block align-[-2px] ${positive ? "text-emerald-600" : "text-red-600"} ${className}`}
    />
  );
}
