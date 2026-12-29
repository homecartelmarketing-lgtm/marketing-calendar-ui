"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Play } from "lucide-react"

export type RunSlot = { date: string; category: string; idea: string; fixture?: string }
type Phase = "idle" | "starting" | "queued" | "running" | "done" | "skipped" | "error"

function collectJobs(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(node)) node.forEach((n) => collectJobs(n, out))
  else if (node && typeof node === "object") {
    const o = node as Record<string, unknown>
    if (typeof o.pipeline_type === "string") out.push(o)
    Object.values(o).forEach((v) => collectJobs(v, out))
  }
  return out
}

async function enqueueBatch(slots: RunSlot[]) {
  const results: Array<{ pipeline_type?: string; queued?: boolean; error?: string }> = []
  const skipped: Array<{ reason?: string }> = []
  for (let i = 0; i < slots.length; i += 60) {
    const chunk = slots.slice(i, i + 60)
    const res = await fetch("/api/automation/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slots: chunk }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`)
    if (Array.isArray(data.results)) results.push(...data.results)
    if (Array.isArray(data.skipped)) skipped.push(...data.skipped)
  }
  return { results, skipped }
}

/** Starts one calendar slot on the Control UI queue and shows its live state. */
export function RunSlotButton({ slot }: { slot: RunSlot }) {
  const [phase, setPhase] = useState<Phase>("idle")
  const [note, setNote] = useState("")
  const pipeline = useRef("")
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  async function poll() {
    try {
      const res = await fetch("/api/automation/status", { cache: "no-store" })
      const data = await res.json()
      const jobs = collectJobs(data).filter((j) => j.pipeline_type === pipeline.current)
      const active = jobs.find((j) => j.status === "running")
      const pending = jobs.find((j) => j.status === "queued" || j.status === "pending")
      if (active) setPhase("running")
      else if (pending) setPhase("queued")
      else {
        const last = jobs[jobs.length - 1]
        setPhase(last && (last.status === "error" || last.status === "failed") ? "error" : "done")
        if (timer.current) clearInterval(timer.current)
      }
    } catch { /* keep polling */ }
  }

  async function run() {
    if (!confirm(`Generate "${slot.idea}" for ${slot.date}? This uses AI credits.`)) return
    setPhase("starting"); setNote("")
    try {
      const { results, skipped } = await enqueueBatch([slot])
      const job = results[0]
      if (!job) { setPhase("skipped"); setNote(skipped[0]?.reason || "Nothing to run"); return }
      if (!job.queued) throw new Error(job.error || "Could not queue")
      pipeline.current = job.pipeline_type || ""
      setPhase("queued")
      timer.current = setInterval(poll, 8000)
    } catch (e) {
      setPhase("error"); setNote(e instanceof Error ? e.message : "Failed")
    }
  }

  const busy = phase === "starting" || phase === "queued" || phase === "running"
  const label = { idle: "Run", starting: "Starting", queued: "Queued", running: "Running", done: "Done - refresh", skipped: "Skipped", error: "Failed" }[phase]
  return (
    <button
      type="button" onClick={run} disabled={busy} title={note || "Generate this slot via the Control UI"}
      className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border-2 border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 transition-opacity hover:opacity-70 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
      {label}
    </button>
  )
}

/** Enqueues a list of slots (e.g. a full day or month TO DO) and polls queue status. */
export function RunBatchButton({
  slots,
  label,
  confirmMessage,
  className = "",
}: {
  slots: RunSlot[]
  label: string
  confirmMessage?: string
  className?: string
}) {
  const [phase, setPhase] = useState<Phase>("idle")
  const [note, setNote] = useState("")
  const [queuedCount, setQueuedCount] = useState(0)
  const pipelines = useRef<Set<string>>(new Set())
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  async function poll() {
    try {
      const res = await fetch("/api/automation/status", { cache: "no-store" })
      const data = await res.json()
      const jobs = collectJobs(data).filter((j) => pipelines.current.has(String(j.pipeline_type || "")))
      const active = jobs.some((j) => j.status === "running")
      const pending = jobs.some((j) => j.status === "queued" || j.status === "pending")
      if (active) setPhase("running")
      else if (pending) setPhase("queued")
      else {
        setPhase("done")
        if (timer.current) clearInterval(timer.current)
      }
    } catch { /* keep polling */ }
  }

  async function run() {
    if (slots.length === 0) return
    const msg = confirmMessage || `Enqueue ${slots.length} slot${slots.length === 1 ? "" : "s"} on Control UI? This spends AI credits.`
    if (!confirm(msg)) return
    setPhase("starting"); setNote("")
    try {
      const { results, skipped } = await enqueueBatch(slots)
      const queued = results.filter((r) => r.queued)
      if (queued.length === 0) {
        setPhase("skipped")
        setNote(`0 queued (${skipped.length} skipped)`)
        return
      }
      pipelines.current = new Set(queued.map((r) => r.pipeline_type || "").filter(Boolean))
      setQueuedCount(queued.length)
      setNote(`${queued.length} queued, ${skipped.length} skipped`)
      setPhase("queued")
      timer.current = setInterval(poll, 8000)
    } catch (e) {
      setPhase("error"); setNote(e instanceof Error ? e.message : "Failed")
    }
  }

  const busy = phase === "starting" || phase === "queued" || phase === "running"
  const text = {
    idle: label,
    starting: "Starting...",
    queued: `Queued (${queuedCount})`,
    running: `Running (${queuedCount})`,
    done: `Done (${queuedCount})`,
    skipped: "Nothing to run",
    error: "Failed",
  }[phase]

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy || slots.length === 0}
      title={note || `Run ${slots.length} slot(s) via Control UI`}
      className={
        className ||
        "flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-400 transition-all hover:border-emerald-400 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
      }
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
      <span>{text}</span>
    </button>
  )
}
