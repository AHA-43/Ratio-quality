# Ratio Quality

An Arabic-first quality inspection and reporting system for coffee shop operations. It connects branch visits, documented findings, approval decisions, and corrective-action follow-up.

## From inspection to follow-up

An inspector selects the branch and records checklist responses, notes, and photo evidence. Drafts can be saved on the device during a visit and synced when a connection is available. An authorized reviewer can approve the inspection or return it for revision. The approved record supports reporting and preserves the findings for later comparison.

```mermaid
flowchart LR
    A[Record branch visit] --> B[Submit inspection]
    B --> C{Review}
    C -->|Return| A
    C -->|Approve| D[Share report]
    D --> E[Track corrective actions]
```

## Business rules

- **Severity determines follow-up.** Corrective actions have default deadlines of 24 hours, 72 hours, or seven days, depending on severity.
- **Correcting a finding preserves the original observation.** A failure fixed during the visit still counts in that inspection's score.
- **Branch scoring and individual training serve different decisions.** Individual barista evaluations can inform training recommendations and are scored separately from the branch.
- **Approved inspections preserve the decision record.** The app prevents edits to approved inspections and records review actions in the audit log.

## Reporting

The system supports PDF, Excel, and PowerPoint exports. Branch managers receive reports for follow-up. Prior visits help inspectors identify recurring findings for the same branch and checklist question.

## Repository guide

- [Application](artifacts/ratio-quality)
- [Firebase setup](docs/FIREBASE-SETUP.md)
- [Operations and known limitations](docs/OPERATIONS.md)


## Live application

[Open Ratio Quality](https://ratio-quality.web.app). Application access requires an invited account.
