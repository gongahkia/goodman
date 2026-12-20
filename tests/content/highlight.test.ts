import { afterEach, describe, expect, it } from 'vitest';
import { clearQuoteHighlight, findQuoteRange, highlightQuote } from '@content/ui/highlight';

describe('quote highlight', () => {
  afterEach(() => {
    clearQuoteHighlight();
    document.body.innerHTML = '';
  });

  it('finds a quote split across elements with different whitespace and case', () => {
    document.body.innerHTML =
      '<p>Any dispute will be resolved by <strong>binding\n   arbitration</strong>, not in court.</p>';
    const range = findQuoteRange('dispute will be resolved by Binding Arbitration');
    expect(range?.toString().replace(/\s+/g, ' ')).toBe('dispute will be resolved by binding arbitration');
  });

  it('ignores Goodman surfaces and script text', () => {
    document.body.innerHTML =
      '<div id="goodman-overlay-host">we may sell your data</div><script>var x = "we may sell your data"</script>';
    expect(findQuoteRange('we may sell your data')).toBeNull();
  });

  it('reports a miss so callers can fall back to the source page', () => {
    document.body.innerHTML = '<p>Nothing relevant here.</p>';
    expect(highlightQuote('class action waiver')).toBe(false);
  });

  it('reports a hit for a quote on the page', () => {
    document.body.innerHTML = '<p>You waive any right to a class action.</p>';
    expect(highlightQuote('waive any right to a class action')).toBe(true);
  });
});
