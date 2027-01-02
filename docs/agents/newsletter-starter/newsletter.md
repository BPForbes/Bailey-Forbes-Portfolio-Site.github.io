# Example Project 2.0.0: one sentence on what is new

Say first what a reader can do now that they could not do before. This paragraph is set larger.

The [new setting](src/example.ts#L2-L4) is on by default. Its [timeout](#more "How long the program waits before it gives up") is 30 seconds.

## Upgrade

```bash
npm install example-project@2.0.0
```

## What changed

[!diff](src/example.ts#L1-L5 "v1.0.0")

```mermaid
flowchart TB
  accTitle: How a request is answered
  accDescr: A request is checked, then answered or refused.
  Request --> Check
  Check -- passes --> Answer
  Check -- fails --> Refuse
```

The wait before try $n$ is:

$$
t_n = 2^n \times 100 \text{ ms}
$$

> [!NOTE]
> Version 1 files still open.

[See the release](https://github.com/BPForbes/Example/releases "button")
