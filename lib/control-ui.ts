import { NextResponse } from "next/server"

/** Server-only bridge to the Control UI on Railway. The token never reaches the browser. */
export function controlUiConfig(): { url: string; token: string } | null {
  const url = (process.env.CONTROL_UI_URL || "").trim().replace(/\/+$/, "")
  const token = (process.env.CONTROL_UI_API_TOKEN || "").trim()
  return url && token ? { url, token } : null
}

export function notConfigured() {
  return NextResponse.json(
    { success: false, error: "Control UI bridge is not configured (CONTROL_UI_URL / CONTROL_UI_API_TOKEN)." },
    { status: 503 },
  )
}

export async function callControlUi(path: string, init: RequestInit = {}) {
  const cfg = controlUiConfig()
  if (!cfg) return notConfigured()
  try {
    const res = await fetch(`${cfg.url}${path}`, {
      ...init,
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}`, ...(init.headers || {}) },
      signal: AbortSignal.timeout(25000),
    })
    const data = await res.json().catch(() => ({}))
    return NextResponse.json({ success: res.ok, ...data }, { status: res.ok ? 200 : res.status })
  } catch {
    return NextResponse.json({ success: false, error: "Control UI is unreachable." }, { status: 502 })
  }
}
