"use client";

import Link from "next/link";
import { useState } from "react";
import type { Messages } from "@/i18n/messages";
import { SparkIcon } from "./icons";

type M = Messages["askClaude"];

function claudeLinks(text: string, prefix: string) {
  const q = encodeURIComponent(`${prefix}${text.trim()}`);
  return { web: `https://claude.ai/new?q=${q}`, app: `claude://claude.ai/new?q=${q}` };
}

/**
 * "Ask Claude": compose a message here, open Claude with it prefilled. Claude then
 * uses the fintrack connector on the person's own subscription; nothing is sent
 * from fintrack's server and there's no API cost.
 */
export function AskClaude({ m, connected }: { m: M; connected: boolean }) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const links = claudeLinks(text, m.prefix);
  const empty = text.trim() === "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${m.prefix}${text.trim()}`);
      setCopied(true);
    } catch {
      // Clipboard can be blocked; the prefilled link still works.
    }
  }

  return (
    <section className="card" aria-labelledby="ask-claude-title">
      <div className="mb-1 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden="true">
          <SparkIcon width={16} height={16} />
        </span>
        <h2 id="ask-claude-title" className="text-[17px] font-bold">{m.title}</h2>
      </div>
      <p className="mb-3 text-sm text-muted">{m.body}</p>

      <label className="sr-only" htmlFor="ask-claude-text">{m.title}</label>
      <textarea
        id="ask-claude-text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCopied(false);
        }}
        rows={2}
        maxLength={2000}
        placeholder={m.placeholder}
        className="input !h-auto resize-none py-3"
      />

      <div className="mt-2 flex flex-wrap gap-2" aria-label={m.examplesLabel}>
        {m.examples.map((ex) => (
          <button key={ex} type="button" onClick={() => setText(ex)} className="chip hover:ring-accent">
            {ex}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <a
          href={empty ? undefined : links.app}
          onClick={empty ? (e) => e.preventDefault() : copy}
          aria-disabled={empty}
          className={`text-sm font-semibold text-accent ${empty ? "pointer-events-none opacity-40" : ""}`}
        >
          {m.openApp}
        </a>
        <a
          href={empty ? undefined : links.web}
          target="_blank"
          rel="noopener noreferrer"
          onClick={empty ? (e) => e.preventDefault() : copy}
          aria-disabled={empty}
          className={`btn btn-primary ${empty ? "pointer-events-none opacity-50" : ""}`}
        >
          {m.open}
        </a>
      </div>

      {copied && <p role="status" className="mt-2 text-right text-xs text-muted">{m.copied}</p>}

      {connected ? (
        <p className="mt-3 text-xs text-muted">{m.tip}</p>
      ) : (
        <p className="mt-3 rounded-2xl bg-subtle px-3 py-2 text-sm">
          {m.notConnected}{" "}
          <Link href="/settings#claude" className="font-semibold text-accent">{m.setUp}</Link>
        </p>
      )}
    </section>
  );
}
