import type { ReactNode } from "react";
import type { IconName } from "./Icon";
import { Icon } from "./Icon.js";

/** Nothing here yet: a muted icon, what this place is, one line of help, and at most one next step. */
export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: { label: string; onClick(): void } }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <p className="empty-title">{title}</p>
      {children && <p className="empty-help">{children}</p>}
      {action && (
        <button className="btn primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
