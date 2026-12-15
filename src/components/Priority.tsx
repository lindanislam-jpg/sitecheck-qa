import { PRIORITIES, type Priority } from "../types";

export function priorityTone(priority: Priority): string {
  return priority === "N/A" ? "na" : priority.toLowerCase();
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`badge badge-${priorityTone(priority)}`}>{priority}</span>;
}

export function PriorityPicker({
  value,
  onChange,
  label,
}: {
  value: Priority;
  onChange: (priority: Priority) => void;
  label: string;
}) {
  return (
    <div className="pri" role="radiogroup" aria-label={label}>
      {PRIORITIES.map((priority) => (
        <button
          key={priority}
          type="button"
          role="radio"
          aria-checked={value === priority}
          className={value === priority ? "is-on" : undefined}
          onClick={() => onChange(priority)}
        >
          {priority}
        </button>
      ))}
    </div>
  );
}
