# Triage Labels

The Matt Pocock engineering skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repository's GitHub Issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (for example, "apply the AFK-ready triage label"), use the corresponding label string from the **Label in our tracker** column. Do **not** attach `ready-for-agent` to Parent Spec issues.

## Bootstrap & Remote Label Safety

- **No automatic remote creation during setup**: governance setup must never automatically create or modify labels on a remote GitHub repository.
- **Explicit creation when needed**: verify the Target Repository first (`gh repo view --json nameWithOwner`), then explicitly create any missing label with:

  ```bash
  gh label create <name> --repo <owner>/<repo>
  ```
