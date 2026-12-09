const INLINE_MATH = 'math:not([display="block"], .tml-display)';

/** Keep Safari keyboard access without adding every small equation to the tab sequence. */
export function mountMathAccessibility(target: Document = document): (() => void) | undefined {
    const root = target.querySelector("[data-stalux-gallery-body]");
    if (!root || typeof IntersectionObserver !== "function") return;
    const equations = root.querySelectorAll<MathMLElement>(INLINE_MATH);
    if (equations.length === 0) return;

    const owned = new Set<MathMLElement>();
    const visible = new Set<MathMLElement>();
    function apply(equation: MathMLElement, overflows: boolean) {
        if (overflows) {
            if (!equation.hasAttribute("tabindex")) {
                equation.setAttribute("tabindex", "0");
                owned.add(equation);
            }
        } else if (owned.delete(equation) && equation.getAttribute("tabindex") === "0") {
            equation.removeAttribute("tabindex");
        }
    }
    function updateBatch(equations: readonly MathMLElement[]) {
        // Read every width before changing focusability; avoid alternating layout reads and writes.
        const states = equations.map((equation) => equation.scrollWidth > equation.clientWidth + 1);
        for (const [index, equation] of equations.entries()) {
            apply(equation, states[index] === true);
        }
    }
    const resize =
        typeof ResizeObserver === "function"
            ? new ResizeObserver((entries) => {
                  const equations = entries
                      .map(({ target: node }) => node as MathMLElement)
                      .filter((equation) => visible.has(equation));
                  updateBatch(equations);
              })
            : undefined;
    const intersection = new IntersectionObserver(
        (entries) => {
            const entered: MathMLElement[] = [];
            for (const { target: node, isIntersecting } of entries) {
                const equation = node as MathMLElement;
                if (isIntersecting) {
                    if (visible.has(equation)) continue;
                    visible.add(equation);
                    entered.push(equation);
                } else if (visible.delete(equation)) {
                    resize?.unobserve(equation);
                }
            }
            updateBatch(entered);
            for (const equation of entered) resize?.observe(equation);
        },
        { rootMargin: "160px 0px" },
    );
    for (const equation of equations) intersection.observe(equation);
    return () => {
        intersection.disconnect();
        resize?.disconnect();
        for (const equation of owned) {
            if (equation.getAttribute("tabindex") === "0") equation.removeAttribute("tabindex");
        }
    };
}
