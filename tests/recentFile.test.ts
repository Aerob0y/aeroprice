/** Remembering the last file chosen in the data upload and Open saved model dialog. */
import { describe, expect, it } from "vitest";
import { canReload, pickWithHandles, recentLabel, recentRecord, reloadFiles, type FileHandleLike, type PickerKind, type RecentFiles, type RecentStore } from "../src/app/recentFile.js";

function memoryStore(): RecentStore & { data: Map<PickerKind, RecentFiles> } {
  const data = new Map<PickerKind, RecentFiles>();
  return { data, get: async (k) => data.get(k), set: async (k, r) => { data.set(k, r); } };
}

function handle(name: string, permission: PermissionState, onRequest: PermissionState = permission, readable = true): FileHandleLike & { asked: number } {
  const h = {
    name,
    asked: 0,
    getFile: async () => { if (!readable) throw new Error("gone"); return new File(["Year,Value\n2025,1"], name); },
    queryPermission: async () => permission,
    requestPermission: async () => { h.asked++; return onRequest; },
  };
  return h;
}

describe("last uploaded file (covers UI-RECENT-001)", () => {
  it("keeps only names, plus handles where the browser gives them, never contents", () => {
    expect(recentRecord(["traffic.csv"])).toEqual({ names: ["traffic.csv"] });
    const h = handle("traffic.csv", "granted");
    const r = recentRecord(["traffic.csv"], [h]);
    expect(Object.keys(r).sort()).toEqual(["handles", "names"]);
    expect(canReload(recentRecord(["a.csv"]))).toBe(false);
    expect(canReload(r)).toBe(true);
  });

  it("labels one or several files", () => {
    expect(recentLabel(undefined)).toBe("");
    expect(recentLabel({ names: ["model.aero"] })).toBe("model.aero");
    expect(recentLabel({ names: ["traffic.csv", "opex.csv", "capex.csv"] })).toBe("traffic.csv and 2 more");
  });

  it("reloads from handles, asking for permission only when not already granted", async () => {
    const kept = handle("traffic.csv", "granted");
    const prompt = handle("opex.csv", "prompt", "granted");
    const files = await reloadFiles({ names: ["traffic.csv", "opex.csv"], handles: [kept, prompt] });
    expect(files.map((f) => f.name)).toEqual(["traffic.csv", "opex.csv"]);
    expect(kept.asked).toBe(0);
    expect(prompt.asked).toBe(1);
  });

  it("fails with a plain message when permission is refused or the file has moved", async () => {
    await expect(reloadFiles({ names: ["a.csv"], handles: [handle("a.csv", "prompt", "denied")] })).rejects.toThrow(/Permission to read a\.csv was not given/);
    await expect(reloadFiles({ names: ["b.csv"], handles: [handle("b.csv", "granted", "granted", false)] })).rejects.toThrow(/may have moved/);
  });

  it("remembers what the handle picker gave, and falls back where there is no such picker", async () => {
    const store = memoryStore();
    const g = globalThis as unknown as { showOpenFilePicker?: unknown };
    expect(await pickWithHandles("data", { "text/csv": [".csv"] }, true, store)).toBeUndefined();
    const h = handle("model.aero", "granted");
    g.showOpenFilePicker = async () => [h];
    try {
      const files = await pickWithHandles("aero", { "application/octet-stream": [".aero"] }, false, store);
      expect(files?.map((f) => f.name)).toEqual(["model.aero"]);
      expect(store.data.get("aero")).toEqual({ names: ["model.aero"], handles: [h] });
      g.showOpenFilePicker = async () => { throw new DOMException("cancelled", "AbortError"); };
      expect(await pickWithHandles("aero", {}, false, store)).toEqual([]);
      expect(store.data.get("aero")?.names).toEqual(["model.aero"]);
      // Refused inside another site's frame: fall back to the plain file input, not a silent nothing.
      g.showOpenFilePicker = async () => { throw new DOMException("cross origin sub frames", "SecurityError"); };
      expect(await pickWithHandles("aero", {}, false, store)).toBeUndefined();
    } finally {
      delete g.showOpenFilePicker;
    }
  });
});
