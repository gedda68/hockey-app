// Kept for existing imports: both variants are now the shared small BackLink button.
import BackLink from "@/components/ui/BackLink";

interface BackButtonProps { href: string; label?: string; className?: string; showArrow?: boolean }

export default function BackButton({ href, label = "Back to Dashboard", className = "" }: BackButtonProps) {
  return <BackLink href={href} className={className}>{label}</BackLink>;
}

export function BackButtonWithIcon({ href, label = "Back to Dashboard", className = "" }: Omit<BackButtonProps, "showArrow">) {
  return <BackLink href={href} className={className}>{label}</BackLink>;
}
