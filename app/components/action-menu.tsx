"use client";
import { useRef } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type MenuEntry = { label: string; danger?: boolean } & ({ onSelect: () => void; href?: undefined } | { href: string; onSelect?: undefined });
/** The one overflow menu of the app. False entries are skipped, so callers can list the fixed order inline. With `text` it is a visible choice instead of „⋯“. */
export function ActionMenu({ label, entries, className = "", text }: { label: string; entries: (MenuEntry | false)[]; className?: string; text?: string }) {
  const shown = entries.filter((e): e is MenuEntry => !!e);
  const trigger = useRef<HTMLButtonElement>(null), chosen = useRef<(() => void) | null>(null);
  if (!shown.length) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger ref={trigger} className={`btn btn-quiet ${text ? "" : "btn-icon "}${className}`} aria-label={label}>
        {text ? <>{text}<ChevronDown size={16} aria-hidden="true" /></> : <MoreHorizontal size={18} aria-hidden="true" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="menu"
        align={text ? "start" : "end"}
        sideOffset={6}
        collisionPadding={12}
        onCloseAutoFocus={(event) => {
          // Run the action once the button has focus again, so a dialog opened from here can return to it.
          const run = chosen.current;
          chosen.current = null;
          if (!run) return;
          event.preventDefault();
          trigger.current?.focus();
          run();
        }}
      >
        {shown.map((e) =>
          e.href !== undefined ? (
            <DropdownMenuItem key={e.label} asChild className="menu-item">
              <a href={e.href}>{e.label}</a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={e.label} className={"menu-item" + (e.danger ? " is-danger" : "")} onSelect={() => { chosen.current = e.onSelect; }}>
              {e.label}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
