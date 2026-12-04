import { FileText } from "lucide-react";

export function JobContentEmptyState({ message }: { message: string }) {
  return (
    <div className="job-content-empty" role="note">
      <FileText size={16} strokeWidth={1.7} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
