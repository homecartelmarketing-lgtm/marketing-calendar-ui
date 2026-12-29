import { callControlUi } from "@/lib/control-ui"

export const dynamic = "force-dynamic"

export async function GET() {
  return callControlUi("/api/queue/status")
}
