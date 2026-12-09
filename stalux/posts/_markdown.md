---
title: Markdown Rendering Examples
tags:
    - Markdown
categories:
    - Markdown
abbrlink: 2cb4f19c
date: "2025-05-11 20:00:00"
updated: "2026-11-20 14:05:46"
desc: 'Inline code var example = "hello";'
cover: http://example.com/favicon.ico
---

# Comprehensive Markdown Syntax Guide

## Basic Syntax

### Headings

# Heading 1

## Heading 2

### Heading 3

#### Heading 4

##### Heading 5

###### Heading 6

### Inline formatting

These examples use the site's dark `accentPreset`. Shape, typeface and decoration make each marker recognizable even when the colors are similar.

| Marker | Source | Rendered |
| --- | --- | --- |
| Emphasis | `*Italic*` | *Italic* |
| Strong | `**Bold**` | **Bold** |
| Combined | `***Bold Italic***` | ***Bold Italic*** |
| Removal | `~~Strikethrough~~` | ~~Strikethrough~~ |
| Highlight | `<mark>Highlight</mark>` | <mark>Highlight</mark> |
| Inline code | `` `const value` `` | `const value` |
| Keyboard key | `<kbd>Esc</kbd>` | <kbd>Esc</kbd> |
| Explicit underline | `<u>Underline</u>` | <u>Underline</u> |

### Lists

#### Unordered Lists

- Item 1

* Item 2

- Item 3

#### Ordered Lists

1. Item 1
2. Item 2
3. Item 3

#### Task Lists

- [x] Completed task
- [ ] Incomplete task

### Links and Images

[Link text](http://example.com)
![Image description](http://example.com/favicon.ico)

### Blockquotes

> This is a blockquote
>
> > This is a nested blockquote
> >
> > > Triple nested blockquote

### Code

Inline code `var example = "hello";`

```javascript title="This is a code example"
// Code block
function example() {
    return "Hello, world!";
}
```

### Horizontal Rules

---

---

---

### Tables

| Header 1 | Header 2 | Header 3 |
| :------- | :------: | -------: |
| Left     |  Center  |    Right |
| Cell     |   Cell   |     Cell |

## Advanced Nesting Examples

### Nested Lists

1. First level
    - Second level
        - Third level
            - Fourth level
    - Back to second level
2. Back to first level

### Nested Blockquotes and Formatting

> First level blockquote
>
> > Second level blockquote
> >
> > **Bold text** with _italics_ inside
> >
> > 1. List within blockquote
> > 2. Second item
> >
> > `Code within blockquote`
>
> Back to first level

### Formatting in Tables

| Feature | Syntax        | Result      |
| ------- | ------------- | ----------- |
| Bold    | `**text**`    | **text**    |
| Italic  | `*text*`      | _text_      |
| Code    | `` `code` ``  | `code`      |
| Link    | `[link](url)` | [link](url) |

### HTML Mixing

<details>
<summary>Expand a disclosure</summary>
The triangle shows whether the section is collapsed or expanded.
</details>

<div>
    <h4>HTML Block</h4>
    <p>This is an <em>HTML paragraph</em> mixed with <strong>Markdown</strong></p>

- Markdown list within HTML
- Second item

> Markdown blockquote within HTML

</div>

### Footnotes

Here is a footnote[^1], and another one[^2].

[^1]: This is the content of the first footnote.

[^2]:
    This is the second footnote, which can span multiple lines.
    Indented content belongs to the footnote.

### LaTeX Math Formulas

> Built-in — Temml converts `$...$` / `$$...$$` to MathML at build time (`features.math` is enabled by default by the Stalux integration). No configuration needed.

Inline formula: $E=mc^2$

Block formula:

$$
\frac{d}{dx}(e^x) = e^x
$$

### Mermaid

> Built-in — Mermaid diagrams render to SVG at build time (MDAST detection + HAST rendering, injected by the Stalux integration). No configuration needed.

**Flowchart**

```mermaid
graph LR
    A[Start] --> B{Is it?}
    B -->|Yes| C[OK]
    B -->|No| D[Fail]
    C --> E[End]
    D --> E
```

**Sequence Diagram**

```mermaid
sequenceDiagram
    Alice->>John: Hello John
    John-->>Alice: Hi Alice
    Alice->>John: How are you?
    John-->>Alice: Great!
```

**Class Diagram**

```mermaid
classDiagram
    Animal <|-- Duck
    Animal <|-- Fish
    Animal : +int age
    Animal : +String gender
    Animal: +isMammal()
    Duck: +String beakColor
    Duck: +swim()
    Fish: -int sizeInFeet
    Fish: -canEat()
```

**State Diagram**

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Processing : start
    Processing --> Success : done
    Processing --> Failed : error
    Success --> [*]
    Failed --> Idle : retry
```

**Flowchart**

```mermaid
flowchart LR
    A[Login] --> B{Dashboard}
    B --> C[Settings]
    B --> D[Profile]
    C --> E[Security]
    C --> F[Notifications]
    D --> G[Edit]
    D --> H[Avatar]
```

## Special Character Escaping

\* Escaped asterisk
\\ Escaped backslash
\` Escaped backtick
\_ Escaped underscore
\{ \} Escaped curly braces
\[ \] Escaped square brackets
\( \) Escaped parentheses
\# Escaped hash
\+ Escaped plus
\- Escaped minus
\. Escaped period
\! Escaped exclamation mark
