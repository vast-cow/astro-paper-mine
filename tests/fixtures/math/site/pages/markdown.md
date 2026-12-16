---
layout: ../Layout.astro
---

# Math rendering

## Table of contents

## Delimiters

Inline \(x^2\), then again \(x^2\).

Display between words $$x^2$$ ends here.

$$x^2$$

\[x^2\]

$$
\begin{aligned}
A &= \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix} \\
B &= \boxed{\boldsymbol{\alpha}} + ⟿
\end{aligned}
\tag{1}\label{eq:matrix}
$$

$$y^2\tag{1}$$

$$z^2\tag{1}$$

See \(\eqref{eq:matrix}\), \(⟿\), and \(\newcommand{\fixtureValue}{42}\fixtureValue\).

## Nested content

- List math \(a+b\).

  $$
  a+b=c+d+e+f+g+h+i+j+k+l+m+n+o+p+q+r+s+t+u+v+w+x+y+z
  $$

> [!NOTE]
> Callout math \(a+b\).
>
> $$
> a+b=c+d+e+f+g+h+i+j+k+l+m+n+o+p+q+r+s+t+u+v+w+x+y+z\tag{wide}
> $$

| Context | Formula                                                                 |
| ------- | ----------------------------------------------------------------------- |
| Inline  | \(a+b\)                                                                 |
| Display | $$a+b=c+d+e+f+g+h+i+j+k+l+m+n+o+p+q+r+s+t+u+v+w+x+y+z\tag{wide-table}$$ |

## Technical content

$x^2$, $HOME, ${PATH}, $(pwd), and $10 to $20 are literal.

Inline code: `\(x^2\) \[x^2\] $$x^2$$`.

```bash file=example.sh
printf '%s\n' "$HOME" "${PATH}" "$(pwd)" # [!code highlight]
```

```math
\(x^2\) \[x^2\] $$x^2$$
\undefinedCommand
```
