# Simple HPD demo script

## The one sentence to remember

**Strategy gives everyone the same trusted facts. MCP brings those facts to the
HPD Assistant. Microsoft Foundry runs the assistant and helps a person plan.**

This demo is not about replacing a housing worker. It is about helping that
worker start faster with clear facts and a useful plan.

This script covers the current **Practice review** experience. To show the
live ADLS-versus-Strategy comparison, use the
[Data Path Lab script](data-path-demo-script.md).

## What the four names mean

Use these plain definitions:

| Name | What to call it on stage | Benefit |
|---|---|---|
| **Strategy** | The shared fact and dashboard system | Everyone sees the same approved numbers. |
| **Mosaic model** | The shared map of the data | It explains what a complaint, building, date, and violation mean. |
| **MCP** | The safe bridge to approved facts | The assistant can read governed data without guessing or scraping screens. |
| **Microsoft Foundry** | The place that runs the AI assistant | It chooses a model, shows tool use, tokens, and estimated cost. |

Avoid calling all four things “AI.” Strategy and Mosaic define the facts. MCP
connects to those facts. Foundry is where the AI assistant runs.

## Before you start

Open [the live demo](https://strategy-heat.eps-demos.site/).

Use this simple setup:

- borough: **Bronx**;
- window: **14 days**;
- complaints: **3**;
- possible violations: **2**; and
- model mode: **Foundry Model Router**.

Keep the optional focus empty at first.

## The seven-minute walkthrough

### 1. Start with the problem — 45 seconds

Say:

> Housing teams receive many records. A complaint can have several problem
> rows. A 311 request is supporting information. A possible violation is not
> yet a final violation.

> Staff need one clear view of what is happening before they decide what to do.

Point to the page heading:

> “Turn heat and hot-water complaints into clear next actions.”

Then say:

> The goal is not to let AI make the decision. The goal is to help a person
> prepare the right review faster.

### 2. Show the benefit of Strategy — 1 minute

Point to the KPI cards and borough table.

Say:

> Strategy gives each number one approved meaning. If two teams ask for the
> complaint count, they get the same count.

> That matters because a raw file can list several problem rows for one
> complaint. Counting rows would make the number too high.

Benefit to repeat:

> **Strategy keeps the numbers consistent.**

### 3. Show the benefit of the Mosaic model — 1 minute

Point to **One metric has one approved meaning** and the source details.

Say:

> The Mosaic model is a shared map of the data. It explains how buildings,
> complaints, 311 requests, and possible violations connect.

> It also stores the approved metric definitions. That prevents every team from
> creating its own version of the same count.

Benefit to repeat:

> **The Mosaic model keeps the meaning of the data clear.**

### 4. Show the benefit of MCP — 1 minute

Open **Show the verified Strategy MCP query**.

Say:

> MCP is a safe bridge. It lets the AI assistant ask Strategy for approved facts.

> The assistant does not read a screenshot or guess a number. It sends a
> read-only request to the model.

Point to `get_projects`, `get_models`, `get_semantics`, and `query`.

Then say:

> Strategy returns governed values such as complaint totals by borough. The page
> shows when the query ran and which saved data it used.

Benefit to repeat:

> **MCP brings the right facts to the assistant without guessing.**

### 5. Set an alert — 1 minute

Scroll to **Set the thresholds and queue a plan**.

Choose:

- **3 complaints**;
- **2 possible violations**; and
- **14 days**.

Say:

> This is an alert, not a decision. If a building reaches either number, the
> building goes into a review queue.

> A staff member still checks the source and chooses the official response.

Select **Bronx** or another area with alerts.

Benefit to repeat:

> **The alert helps staff find the buildings that may need attention first.**

### 6. Run HPD Assistant in Microsoft Foundry — 1.5 minutes

Click **Queue a person-reviewed plan**.

While it runs, say:

> Microsoft Foundry runs HPD Assistant. The assistant reads the approved
> Strategy values, the practice building records, and official guidance.

> It does not recalculate the Strategy count. It explains what is known, what is
> missing, and what a person should check next.

When the result appears, point to:

- the model that answered;
- input, cached-input, and output tokens;
- MCP or other tool calls;
- the cited sources; and
- the short action plan.

Then switch from **Fixed deployed model** to **Foundry Model Router** and run the
same request again.

Say:

> The fixed mode always uses the selected model. The Model Router chooses a
> suitable model for this request. The page shows the model actually used and
> the estimated cost difference.

Benefit to repeat:

> **Foundry turns trusted facts into a clear plan while showing cost and tool
> use.**

### 7. Close with the human decision — 45 seconds

Say:

> The system prepares the work. A person still makes the official decision.

> Strategy gives the approved facts. The Mosaic model gives those facts one
> meaning. MCP brings them to the assistant. Microsoft Foundry runs the assistant.
> Housing staff verify the plan and act.

End with:

> The benefit is faster, more consistent review. It is not automated enforcement.

## One-minute version

Use this if time is short:

> This demo answers one question: how can housing staff find important heat and
> hot-water cases faster without letting AI make the final decision?

> Strategy keeps the numbers consistent. The Mosaic model explains what each
> number means and how records connect. MCP securely carries those approved
> facts to the assistant. Microsoft Foundry runs HPD Assistant, which explains
> the evidence and prepares a next-step plan.

> We set a simple alert. We choose a building area. The assistant returns a plan,
> cites its sources, and shows the model, tools, tokens, and cost. A housing
> staff member checks the plan and makes the official decision.

## Simple answers to likely questions

### Why use Strategy?

Because teams need the same trusted definition for every number.

### What is the Mosaic model?

It is the shared map that explains the data and connects buildings to
complaints, 311 requests, and possible violations.

### What is MCP?

It is a standard, read-only bridge. It lets an assistant request approved facts
from Strategy.

### What does Microsoft Foundry do?

It runs HPD Assistant. It connects the model, tools, safety controls, token
usage, and cost information.

### Can the AI issue a violation?

No. It only prepares a person-reviewed plan.

### Are the borough totals live?

The main review page keeps a real, verified MCP result with the governed
dashboard snapshot. The Data Path Lab starts a fresh live MCP query each time.
The app's approved Managed Identity handles OAuth, so visitors do not sign in.

In **Data Path Lab**, the behavior is different. One click runs a new ADLS query
and a new Strategy MCP query for the same frozen question. The page reports an
exact match only after both live tables agree.

### Why are some values still from a saved snapshot?

The current Mosaic model exposes approved complaint and possible-violation
totals. It does not yet expose approved open-work or 311 measures. The page
labels those values clearly.
