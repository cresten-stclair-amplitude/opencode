import { expect, test } from "bun:test"
import { TextRenderable, type Renderable } from "@opentui/core"
import { Locale } from "../src/util/locale"
import { createAppFixture } from "./fixture/app"
import { directory, json } from "./fixture/tui-client"

function labels(node: Renderable): string[] {
  if (node instanceof TextRenderable) return [node.plainText]
  return node.getChildren().flatMap(labels)
}

test.each([true, false])("turn timestamps enabled=%s on restored transcript rows", async (enabled) => {
  const sent = Date.parse("2026-12-10T23:57:01Z")
  const streamed = sent + 60_000
  const toolDone = streamed + 60_000
  const replied = toolDone + 60_000
  const session = {
    id: "ses_timestamps",
    title: "Timestamps",
    projectID: "proj_test",
    location: { directory },
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: sent, updated: replied },
  }
  const assistant = { type: "assistant", agent: "build", model: { providerID: "fixture", id: "fixture" } }
  const messages = [
    { type: "user", id: "msg_0001", text: "Question", time: { created: sent } },
    {
      ...assistant,
      id: "msg_0002",
      finish: "tool-calls",
      content: [
        { type: "text", text: "Checking" },
        { type: "text", text: "One more detail" },
      ],
      time: { created: sent, streamed, completed: toolDone },
    },
    {
      ...assistant,
      id: "msg_0003",
      finish: "stop",
      content: [{ type: "text", text: "Answer" }],
      time: { created: toolDone, completed: replied },
    },
  ]
  await using app = await createAppFixture({
    width: 80,
    height: 40,
    args: { sessionID: session.id },
    config: { animations: false, experimental: { "turn-timestamps": enabled } },
    fetch: (url) => {
      if (url.pathname === `/api/session/${session.id}`) return json({ data: session })
      if (url.pathname === `/api/session/${session.id}/message`)
        return json({ data: messages.toReversed(), cursor: {} })
      if (url.pathname === `/api/session/${session.id}/inbox`) return json({ data: [] })
    },
  })
  await app.ready
  await app.waitFor(() => labels(app.renderer.root).some((label) => label.includes("fixture")))
  const text = labels(app.renderer.root).join("\n")
  for (const time of [sent, streamed, replied]) {
    expect(text.split(Locale.timestamp(time)).length - 1).toBe(enabled ? 1 : 0)
  }
  expect(text).not.toContain(Locale.timestamp(toolDone))
})
