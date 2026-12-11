import { useState } from "react";
import { MAX_CHANNELS } from "../lib/state.js";
import { Dialog } from "./Dialog.js";

export function NewChannelDialog({ count, onCreate, onClose }: { count: number; onCreate(name: string, purpose: string): Promise<void>; onClose(): void }) {
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const left = MAX_CHANNELS - count;
  return (
    <Dialog title="New channel" onClose={onClose}>
      <form
        className="dialog-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && left > 0) void onCreate(name, purpose);
        }}
      >
        <label className="field">
          <span>Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="design" />
        </label>
        <label className="field">
          <span>What it's for</span>
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={200} placeholder="Optional" />
        </label>
        <p className="muted small">
          Workspaces keep to {MAX_CHANNELS} channels so conversation stays in a few rooms. {left} left.
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim() || left <= 0}>
            Create channel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
