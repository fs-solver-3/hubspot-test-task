# Workflow — Emergency vs Standard routing

Build sheet for the contact-based workflow that turns a form submission into a
Deal and routes it. HubSpot has no public create API for workflows, so this is
built once in **Automation → Workflows**; everything it depends on (properties,
form, theme) is in code elsewhere in this repo.

**Name:** `Dispatch routing — Emergency vs Standard`
**Type:** Contact-based
**Re-enrolment:** On — re-enrol when the form is submitted again (a repeat
caller is a new job, not a duplicate).

---

## Shape

```mermaid
flowchart TD
    A["Trigger: form submission<br/>Service estimator - dispatch request"] --> B{"urgency_level"}

    B -->|emergency| C["Create Deal<br/>stage: Appointment scheduled<br/>priority: High"]
    B -->|standard| D["Create Deal<br/>stage: Appointment scheduled<br/>priority: Medium"]

    C --> E["Rotate owner: On-call crew"]
    E --> F["Internal email + in-app notify<br/>Dispatch team"]
    F --> G["Task: Call back<br/>due in 15 minutes"]
    G --> H["Set hs_lead_status = Urgent<br/>Set lifecycle = Lead"]
    H --> I["Delay 20 minutes"]
    I --> J{"Deal stage still<br/>Appointment scheduled?"}
    J -->|yes| K["Escalate: email dispatch manager"]
    J -->|no| L["End"]

    D --> M["Rotate owner: Scheduling team"]
    M --> N["Send contact confirmation email"]
    N --> O["Task: Confirm slot<br/>due next business day"]
    O --> P["Set lifecycle = Lead"]
```

---

## 1. Trigger

**Enrolment trigger → Form submission**

| Setting | Value |
| --- | --- |
| Form | `Service estimator - dispatch request` |
| On page | Any page |

> Trigger on the form rather than on `urgency_level` having a value. The
> property persists on the contact after the first job, so a property-based
> trigger would never fire a second time without extra guard conditions.

---

## 2. Branch

**Action → Branch → Based on a property value** (not a yes/no branch — a value
branch keeps the diagram readable if a third tier is ever added).

| Branch | Condition |
| --- | --- |
| Emergency | `Urgency level` *is any of* `Emergency dispatch` |
| Standard | `Urgency level` *is any of* `Standard booking` |
| None met | Falls through to the Standard path |

The values come from `urgency_level`, written by the estimator module from
`urgency.emergency_value` / `urgency.standard_value` in its field settings. If
someone edits those fields in the page editor, this branch has to be updated to
match — that coupling is called out in the module's help text.

---

## 3. Emergency path

### 3.1 Create record → Deal

| Deal property | Value |
| --- | --- |
| Deal name | `EMERGENCY — ` + `Contact: First name` + ` ` + `Contact: Last name` + ` (` + `Contact: Plumbing service type` + `)` |
| Pipeline | Sales Pipeline |
| Deal stage | Appointment scheduled |
| Amount | `Contact: Estimated quote amount` |
| Close date | Today |
| Priority | High |
| Urgency level | `Contact: Urgency level` |
| Plumbing service type | `Contact: Plumbing service type` |
| Estimated quote amount | `Contact: Estimated quote amount` |
| Associate with | The enrolled contact |

`Amount` is taken from `estimated_quote_amount`, which `module.js` writes as a
plain rounded number — not the display range — precisely so it lands in a
currency field without parsing.

### 3.2 Rotate record owner

Rotate `Contact owner` across the **On-call crew** team, then
*Set property value* → Deal owner = `Contact: Contact owner`.

### 3.3 Notify

- **Send internal email notification** → On-call crew. Subject:
  `EMERGENCY plumbing request — {{ contact.zip }} — {{ contact.plumbing_service_type }}`
  Body includes phone, ZIP, estimate, and the free-text `message` field.
- **Send in-app notification** → Deal owner.

### 3.4 Task

**Create task**

| Field | Value |
| --- | --- |
| Title | `Call back within 15 min — EMERGENCY` |
| Type | Call |
| Due | 15 minutes from now |
| Priority | High |
| Assigned to | Deal owner |
| Associated with | Contact + Deal |

### 3.5 Stamp the contact

- `Lead status` → `Urgent`
- `Lifecycle stage` → `Lead`

### 3.6 Escalation guard

**Delay** 20 minutes → **Branch**: if the Deal stage is *still*
`Appointment scheduled`, send an internal email to the dispatch manager. This
is what makes the emergency path a real SLA rather than a notification.

---

## 4. Standard path

### 4.1 Create record → Deal

Same mapping as 3.1 with:

| Deal property | Value |
| --- | --- |
| Deal name | `Contact: First name` + ` ` + `Contact: Last name` + ` — ` + `Contact: Plumbing service type` |
| Deal stage | Appointment scheduled |
| Close date | 7 days from now |
| Priority | Medium |

### 4.2 Rotate record owner

Rotate across the **Scheduling team**, then copy to Deal owner as above.

### 4.3 Confirmation email

**Send email** → marketing email `Estimate received — booking confirmation`,
with `{{ contact.estimated_quote_amount }}` and
`{{ contact.plumbing_service_type }}` tokens in the body.

### 4.4 Task

| Field | Value |
| --- | --- |
| Title | `Confirm booking slot` |
| Type | Call |
| Due | 1 business day |
| Priority | Medium |
| Assigned to | Deal owner |

### 4.5 Stamp the contact

`Lifecycle stage` → `Lead`.

---

## Testing it

1. Open the live page, choose **Burst pipe / no water**, pick
   **Emergency dispatch**, tick an add-on.
2. Confirm the summary panel total changes and the badge turns red.
3. Submit with a real address you can receive mail at.
4. In the CRM, check the contact has all three custom properties set and that
   `estimated_quote_amount` matches the number shown on the page.
5. Check the Deal exists, is associated to the contact, carries the amount, and
   that the 15-minute task was created.
6. Repeat with **Standard booking** and confirm it takes the other branch.

The workflow's **History** tab shows which branch each enrolment took — that is
the screen to show when walking through this.
