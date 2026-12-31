(function(root){
function _extractInsensitiveRegions(xslt) {
  const regions = [];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g;
  const stripped = xslt.replace(re, (match) => {
    const newlines = (match.match(/\n/g) || []).length;
    const idx = regions.length;
    regions.push(match);
    return '' + idx + '' + '\n'.repeat(newlines);
  });
  const restore = (s) => s.replace(/(\d+)/g, (full, idxStr) => {
    return regions[Number(idxStr)] ?? full;
  });
  return { stripped, restore };
}

function rewriteCPICalls(xslt) {
  const JS_NS = 'http://saxonica.com/ns/globalJS';

  const { stripped, restore } = _extractInsensitiveRegions(xslt);
  const hasCPI = /cpi:set(?:Header|Property)/.test(stripped);
  if (!hasCPI) return { rewritten: xslt, hasCPI: false };
  xslt = stripped;

  const hasJsNs = /xmlns:js\s*=/.test(xslt);
  xslt = xslt.replace(/\s*xmlns:cpi\s*=\s*(?:"[^"]*"|'[^']*')/g,
    hasJsNs ? '' : ` xmlns:js="${JS_NS}"`);

  xslt = xslt.replace(/(exclude-result-prefixes\s*=\s*)(["'])([^"']*)\2/g, (_, attr, q, val) => {
    const parts = val.split(/\s+/).filter(p => p !== 'cpi' && p !== '');
    if (parts.length === 0) return '';
    return attr + q + parts.join(' ') + q;
  });

  xslt = xslt.replace(/cpi:setHeader\s*\(/g,    'js:cpiSetHeader(');
  xslt = xslt.replace(/cpi:setProperty\s*\(/g,  'js:cpiSetProperty(');

  return { rewritten: restore(xslt), hasCPI: true };
}

// Ensure js: namespace is always in exclude-result-prefixes so it never leaks
// into output — mirrors CPI runtime behaviour.
function ensureJsExcluded(xslt) {
  if (!/xmlns:js\s*=/.test(xslt)) return xslt;

  const { stripped, restore } = _extractInsensitiveRegions(xslt);

  if (/(exclude-result-prefixes\s*=)/.test(stripped)) {
    return restore(stripped.replace(/(exclude-result-prefixes\s*=\s*)(["'])([^"']*)\2/g, (_, attr, q, val) => {
      const parts = val.split(/\s+/).filter(p => p !== 'js');
      parts.push('js');
      return attr + q + parts.filter(Boolean).join(' ') + q;
    }));
  } else {
    return restore(stripped.replace(/(<xsl:(?:stylesheet|transform)\b[^>]*?)(\s*>)/, '$1 exclude-result-prefixes="js"$2'));
  }
}


root.XSLTCore={rewriteCPICalls,ensureJsExcluded};
})(globalThis);
