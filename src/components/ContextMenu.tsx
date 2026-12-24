import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { IconName } from "./Icon";
import { Icon } from "./Icon.js";

export interface MenuItem {
  label: string;
  onPick?: () => void;
  /** A submenu, shown beside the item. */
  items?: MenuItem[];
  danger?: boolean;
  disabled?: boolean;
  /** A thin line above this item. */
  divider?: boolean;
  hint?: string;
  icon?: IconName;
  /** For a choice: whether this is the current one. */
  checked?: boolean;
}

export interface MenuAt {
  x: number;
  y: number;
  items: MenuItem[];
}

/** A right-click menu (also opened from More buttons). Arrow keys, Enter and Esc work; it stays inside the window. */
export function ContextMenu({ at, onClose }: { at: MenuAt; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: at.x, y: at.y });
  const [sub, setSub] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
    (el.querySelector("button:not(:disabled)") as HTMLButtonElement | null)?.focus();
  }, [at]);

  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    const t = setTimeout(() => window.addEventListener("mousedown", down), 0);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = (e.target as HTMLElement).closest('[role="menu"]');
    const btns = [...(list?.querySelectorAll(":scope > button:not(:disabled), :scope > .menu-parent > button:not(:disabled)") ?? [])] as HTMLButtonElement[];
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    btns[(i + (e.key === "ArrowDown" ? 1 : btns.length - 1)) % btns.length]?.focus();
  };

  return (
    <div className="context-menu" role="menu" ref={ref} style={{ left: pos.x, top: pos.y }} onKeyDown={move} onContextMenu={(e) => e.preventDefault()}>
      {at.items.map((it, i) => (
        <MenuRow key={`${it.label}-${i}`} item={it} open={sub === i} onHover={() => setSub(it.items ? i : null)} onClose={onClose} />
      ))}
    </div>
  );
}

/** The submenu opens beside its item, so nothing moves under the pointer:
 *  to the right, or to the left when there's no room, and never past the bottom. */
function Submenu({ items, onClose }: { items: MenuItem[]; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<{ left?: string; right?: string; top: number }>({ left: "100%", top: -5 });
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement?.getBoundingClientRect();
    if (!el || !parent) return;
    const r = el.getBoundingClientRect();
    const top = Math.min(-5, window.innerHeight - 4 - r.height - parent.top);
    setSide(parent.right + r.width + 4 > window.innerWidth ? { right: "100%", top } : { left: "100%", top });
  }, []);
  return (
    <div className="context-menu submenu" role="menu" ref={ref} style={side}>
      {items.map((s, k) => (
        <MenuRow key={`${s.label}-${k}`} item={s} open={false} onHover={() => {}} onClose={onClose} />
      ))}
    </div>
  );
}

function MenuRow({ item, open, onHover, onClose }: { item: MenuItem; open: boolean; onHover(): void; onClose(): void }) {
  const row = (
    <button
      role={item.checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={item.checked}
      className={`menu-item${item.danger ? " danger" : ""}${open ? " open" : ""}`}
      disabled={item.disabled}
      aria-haspopup={item.items ? "menu" : undefined}
      aria-expanded={item.items ? open : undefined}
      onMouseEnter={onHover}
      onFocus={onHover}
      onKeyDown={(e) => {
        if (item.items && e.key === "ArrowRight") {
          e.preventDefault();
          (e.currentTarget.nextElementSibling?.querySelector("button") as HTMLButtonElement | null)?.focus();
        }
        const parent = e.currentTarget.closest(".menu-parent")?.querySelector("button");
        if (e.key === "ArrowLeft" && parent && parent !== e.currentTarget) {
          e.preventDefault();
          parent.focus();
        }
      }}
      onClick={() => {
        if (item.items) return onHover();
        onClose();
        item.onPick?.();
      }}
    >
      {item.icon && <Icon name={item.icon} />}
      <span className="menu-label">{item.label}</span>
      {item.hint && <span className="menu-hint">{item.hint}</span>}
      {item.checked && <Icon name="check" />}
      {item.items && <Icon name="chevron-right" />}
    </button>
  );
  return (
    <>
      {item.divider && <div className="menu-divider" role="separator" />}
      {item.items ? (
        <div className="menu-parent">
          {row}
          {open && <Submenu items={item.items} onClose={onClose} />}
        </div>
      ) : (
        row
      )}
    </>
  );
}
