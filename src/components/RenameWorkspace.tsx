import { useState } from "react";
import { Dialog } from "./Dialog.js";

/** Rename the workspace for everyone in it (the owner and admins). */
export function RenameWorkspace({ name, folder, onRename, onClose }: { name: string; folder: boolean; onRename(name: string): Promise<void>; onClose(): void }) {
  const [value, setValue] = useState(name);
  const next = value.trim();
  return (
    <Dialog title="Rename workspace" onClose={onClose}>
      <form
        className="dialog-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (next) void onRename(next).then(onClose);
        }}
      >
        <label className="field">
          <span>Name</span>
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} maxLength={40} />
        </label>
        <p className="muted small">Everyone in the workspace sees the new name.{folder && " The shared folder keeps its own name."}</p>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!next || next === name}>
            Rename
          </button>
        </div>
      </form>
    </Dialog>
  );
}
