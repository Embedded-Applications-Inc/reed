# Math and diagrams

Open this in Reed to see every kind at once. Click any of them to see its source.

## Math in a line

Euler wrote $e^{i\pi} + 1 = 0$. A fraction $\frac{a}{b}$ stays small, and $$\sum_{i=1}^{n} i$$ is full size.

Not math: it costs $5 and $6, or $5-$6. Neither is `$x$` or \$x$.

A mistake: $\frac{1$.

## Math on its own lines

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

$$\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$$

$$
\begin{aligned}
a &= b + c \\
  &= d
\end{aligned}
$$

```math
f(x) = \begin{cases} 1 & x > 0 \\ 0 & \text{otherwise} \end{cases}
```

> In a quote:
>
> $$
> E = mc^2
> $$

- In a list:

  $$
  a^2 + b^2 = c^2
  $$

A mistake:

$$
\frac{1
$$

## Diagrams

```mermaid
flowchart LR
  A[Start] --> B{Works?}
  B -->|yes| C[Ship it]
  B -->|no| D[Fix it]
  D --> B
  click C href "https://example.com"
```

```mermaid
sequenceDiagram
  Alice->>Bob: Hello
  Note over Bob: thinks
  Bob-->>Alice: Hi
```

```mermaid
classDiagram
  Animal <|-- Duck
  Animal : +int age
```

```mermaid
stateDiagram-v2
  [*] --> Still
  Still --> Moving : go
  Moving --> [*]
```

```mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : places
```

```mermaid
gantt
  title Plan
  dateFormat YYYY-MM-DD
  section Work
  Design :a, 2026-01-01, 3d
  Build :b, after a, 5d
```

```mermaid
pie title Pets
  "Dogs": 3
  "Cats": 4
```

```mermaid
gitGraph
  commit
  branch feature
  commit
  checkout main
  merge feature
```

```mermaid
mindmap
  root
    one
    two
```

```mermaid
timeline
  title Years
  2020 : a
  2021 : b
```

A mistake:

```mermaid
flowchart LR
  A --> B -->
```

An unknown kind:

```mermaid
nonsense
```
