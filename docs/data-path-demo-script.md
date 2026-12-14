# Live Data Path Lab demo script

## Goal

Show that Strategy Mosaic can answer the same question from a compact governed
query instead of sending raw ADLS data to a model. Keep the claim accurate:
Mosaic reduces semantic and token work. A hand-written ADLS code query can
still be faster.

## Before the audience arrives

Open the live demo and select **Data Path Lab**.

Confirm:

- the saved window shows **Nov 1–24, 2026**;
- one of the two canned questions is selected;
- the page says the live paths are ready; and
- the previous result is cleared before the presentation.

## Five-minute walkthrough

### 1. Set up the question — 30 seconds

Say:

> We will ask the same business question of the same saved data.

Choose:

> Show distinct complaints and possible violation records by borough.

Point to the frozen snapshot dates.

Say:

> The fair comparison is the same question and the same data window.

### 2. Explain the three lanes — 45 seconds

Point from left to right.

Say:

> The direct ADLS lane reads one saved file and aggregates it in code. That is
> often fast, but the application has to own the metric rule.

> The raw-file lane shows what not to do. Sending the file text to a model
> would use hundreds of thousands or millions of tokens.

> The Mosaic lane asks Strategy for governed facts through a read-only MCP
> query. It returns only the business answer.

### 3. Start the live race — 30 seconds

Click **Race both paths live**.

Say:

> The button starts the ADLS query and the Strategy MCP query together.
> Neither result is shown as a winner until the exact-answer check finishes.

If a local or test deployment uses saved results, say that clearly. Do not
call it live.

### 4. Compare time — 45 seconds

Point to the ADLS and Strategy time cards.

Say:

> Direct code can be faster because it is one fixed calculation. Strategy
> adds model planning and MCP calls.

> The benefit is not simply that Mosaic always wins on speed. The benefit is
> that the meaning of every number already lives in the shared model.

### 5. Compare token work — 1 minute

Point to the compact data path bar.

Say:

> The raw CSV is the large baseline. The Strategy query returns the same
> answer in a few thousand model tokens.

> That saves prompt data, but it does not erase all cost. The lab shows the
> model, input tokens, cached-input tokens, output tokens, tool calls, and
> estimated cost.

Do not repeat a savings percentage from an earlier run. Use the value shown
for the current question.

### 6. Show the accuracy check — 1 minute

Wait for **Exact match**.

Say:

> The API parsed the real ADLS result and the real MCP query output. The
> borough and metric values match.

Then open **Technical request details**.

Say:

> The Strategy query pins the exact borough, complaint, and possible-violation
> objects. That prevents a natural-language request from selecting a different
> borough field.

If the page shows **Mismatch**, stop the savings claim. Explain that the run is
not valid until the definitions or snapshot are corrected.

### 7. Close with the value statement — 45 seconds

Say:

> ADLS is the source store. Strategy Mosaic is the governed meaning. For a
> fixed code calculation, direct ADLS can be faster. For AI and cross-team
> reuse, Mosaic reduces raw data movement, repeated logic, and token work.

End with:

> The demo shows one governed answer, measured three ways, with the final
> comparison based on exact returned values.

## Short version

> This lab asks the same frozen question of ADLS and Strategy Mosaic. We start
> both paths at once and compare the answers, time, token use, tools, and cost.
> Direct code can be faster, but it must own the metric logic. Mosaic moves a
> compact governed result through MCP, so AI tools do not need the raw file.
> The page shows the savings only after the two answers match exactly.

## Questions to expect

### Does Strategy always win on speed?

No. A narrow code query can be faster. Strategy removes duplicate semantic
work and is valuable when the same approved meaning must serve many tools.

### Is raw-file-to-model measured live?

No. It is a labeled teaching baseline. It measures the saved file's token
volume without making a wasteful paid model call.

### Is the Strategy result a saved screenshot?

Not in the Azure live race. The button invokes the read-only Foundry prompt
agent and parses the completed MCP `query` output. Local preview uses a
clearly labeled saved result only when live endpoints are absent.

### What happens if the two answers differ?

The page shows **Mismatch** and does not support a savings claim from that
run.
