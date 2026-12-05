"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Messages } from "./messages";

type ClientMessages = Messages["client"];

const Ctx = createContext<ClientMessages | null>(null);

/** Hands the few strings client components need down from the server. */
export function I18nProvider({ messages, children }: { messages: ClientMessages; children: ReactNode }) {
  return <Ctx.Provider value={messages}>{children}</Ctx.Provider>;
}

export function useClientMessages(): ClientMessages {
  const m = useContext(Ctx);
  if (!m) throw new Error("useClientMessages must be used inside I18nProvider");
  return m;
}
