import { NextRequest } from "next/server"
import { callControlUi } from "@/lib/control-ui"

export const dynamic = "force-dynamic"

type Slot = { date: string; category: string; idea: string; fixture?: string }

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const raw: unknown = body?.slots
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) {
    return Response.json({ success: false, error: "slots must be a list of 1-60 items" }, { status: 400 })
  }
  const slots: Slot[] = raw
    .filter((s) => s && typeof s.date === "string" && typeof s.category === "string" && typeof s.idea === "string")
    .map((s) => ({
      date: s.date.slice(0, 10),
      category: s.category,
      idea: s.idea,
      fixture: typeof s.fixture === "string" && s.fixture ? s.fixture : undefined,
    }))
  if (slots.length === 0) return Response.json({ success: false, error: "no valid slots" }, { status: 400 })
  const path = body?.dryRun ? "/api/calendar/plan-slots" : "/api/calendar/run-slots"
  return callControlUi(path, { method: "POST", body: JSON.stringify({ slots }) })
}
