import { useEffect, useState } from "react";

export interface DemoRecordDto {
  slug: "diploma" | "transcript" | "birth" | "revoked";
  url: string;
  body: unknown | null;
}

let cache: Promise<DemoRecordDto[]> | undefined;
export function useDemoRecords(): DemoRecordDto[] | undefined {
  const [list, setList] = useState<DemoRecordDto[]>();
  useEffect(() => {
    cache ??= fetch("/api/demo/records")
      .then((r) => (r.ok ? (r.json() as Promise<DemoRecordDto[]>) : []))
      .catch(() => {
        cache = undefined;
        return [];
      });
    let live = true;
    void cache.then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);
  return list;
}

/** Hands a full record (body) to the verify page for one navigation, keyed by its payload. */
export function stashBody(url: string, body: unknown) {
  try {
    sessionStorage.setItem("dokiman.body", JSON.stringify({ payload: url.split("#")[1] ?? url, body }));
  } catch {
    /* storage blocked: the card is still verified */
  }
}
export function takeBody(payload: string): unknown {
  try {
    const raw = sessionStorage.getItem("dokiman.body");
    if (!raw) return undefined;
    const j = JSON.parse(raw) as { payload: string; body: unknown };
    return j.payload === payload ? j.body : undefined;
  } catch {
    return undefined;
  }
}

export const payloadOf = (url: string) => url.split("#")[1] ?? url;
