/**
 * Ends what a nested x-if or x-for drew when the element around its template goes away.
 *
 * Alpine 3.13 ends an element's effects by walking its children, but a template's own cleanup
 * takes what it drew out of the page before the walk gets there. Those elements stay in memory
 * with their effects running: each conversation closed was drawn again, unseen, with every one
 * opened after it.
 */
document.addEventListener('alpine:init', () => {
    Alpine.interceptInit(template => {
        if (template.tagName !== 'TEMPLATE') return;
        // Alpine runs these in the order they were added, and directives add theirs after this.
        Alpine.onAttributeRemoved(template, 'nested-templates', () => {
            const drawn = [template._x_currentIfEl, ...Object.values(template._x_lookup || {})];
            drawn.filter(Boolean).forEach(element => Alpine.destroyTree(element));
        });
    });
});
