(function(root){
// Retain original source offsets but ignore XML text, XPath string literals
// and nested XPath comments when locating executable extension functions.
function cpiCallSource(xslt) {
  if (!/\bcpi:/.test(xslt)) return '';
  const blank = value => value.replace(/[^\r\n]/g, ' ');
  const source = xslt.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, blank);
  const output = blank(source).split('');
  // Source offsets are data, not object property names. Preserve UTF-16 offsets
  // without writing user-derived keys to an array or prototype-bearing object.
  const executableCharacters = new Map();
  const expressionAttributes = new Set(['select', 'test', 'match', 'use', 'use-when', 'group-by', 'group-adjacent', 'group-starting-with', 'group-ending-with', 'count', 'from', 'value', 'initial-value']);
  const tagRe = /<(?:[^>"']|"[^"]*"|'[^']*')*>/g;
  let tag;
  while ((tag = tagRe.exec(source))) {
    const attrRe = /([\w:.-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
    let attr;
    while ((attr = attrRe.exec(tag[0]))) {
      if (attr[1].startsWith('xmlns')) continue;
      const offset = tag.index + attr.index + attr[0].indexOf(attr[2]) + 1;
      const value = attr[3];
      const quoteAt = index => {
        if (value[index] === '"' || value[index] === "'") return { value: value[index], length: 1 };
        const entity = value.slice(index).match(/^&(?:quot|apos|#0*(?:34|39)|#x0*(?:22|27));/i);
        return entity ? { value: /quot|34|22/i.test(entity[0]) ? '"' : "'", length: entity[0].length } : null;
      };
      const isExpression = /^<xsl:/.test(tag[0]) && expressionAttributes.has(attr[1]);
      let quote = null, comments = 0, braces = 0;
      for (let index = 0; index < value.length;) {
        const pair = value.slice(index, index + 2);
        if (!isExpression && !braces && (pair === '{{' || pair === '}}')) { index += 2; continue; }
        if (!quote && pair === '(:') { comments++; index += 2; continue; }
        if (comments && pair === ':)') { comments--; index += 2; continue; }
        if (comments) { index++; continue; }
        const token = quoteAt(index);
        if (token) {
          if (!quote && (isExpression || braces)) executableCharacters.set(offset + index, '0');
          index += token.length;
          if (quote === token.value) {
            const next = quoteAt(index);
            if (next?.value === quote) index += next.length;
            else quote = null;
          } else if (!quote) quote = token.value;
          continue;
        }
        if (!quote) {
          if (!isExpression && value[index] === '{') braces++;
          else if (!isExpression && value[index] === '}') braces = Math.max(0, braces - 1);
          else if (isExpression || braces) executableCharacters.set(offset + index, value[index]);
        }
        index++;
      }
    }
  }
  return output.map((character, index) => executableCharacters.get(index) ?? character).join('');
}
function rewriteCPICalls(xslt) {
  const JS_NS = 'http://saxonica.com/ns/globalJS';
  const calls = [...cpiCallSource(xslt).matchAll(/\bcpi:(setHeader|setProperty)(?=\s*\()/g)];
  if (!calls.length) return { rewritten: xslt, hasCPI: false };
  // An existing js namespace belongs to the user's stylesheet.
  let prefix = 'xdCpi';
  while (new RegExp('xmlns:' + prefix + '\\s*=').test(xslt)) prefix += '_';
  for (const call of calls.reverse()) {
    const name = prefix + ':cpi' + call[1][0].toUpperCase() + call[1].slice(1);
    xslt = xslt.slice(0, call.index) + name + xslt.slice(call.index + call[0].length);
  }
  xslt = xslt.replace(/(<xsl:(?:stylesheet|transform)\b)/, '$1 xmlns:' + prefix + '="' + JS_NS + '"');
  xslt = xslt.replace(/<xsl:(?:stylesheet|transform)\b(?:[^>"']|"[^"]*"|'[^']*')*>/, tag => {
    const attr = /(exclude-result-prefixes\s*=\s*)(["'])([^"']*)\2/;
    if (attr.test(tag)) return tag.replace(attr, (_, name, quote, value) => {
      const parts = value.split(/\s+/).filter(Boolean);
      if (!parts.includes('#all')) parts.push(prefix);
      return name + quote + parts.join(' ') + quote;
    });
    return tag.replace(/\/?>(?=$)/, end => ' exclude-result-prefixes="' + prefix + '"' + end);
  });
  return { rewritten: xslt, hasCPI: true };
}

// Ensure js: namespace is always in exclude-result-prefixes so it never leaks
// into output — mirrors CPI runtime behaviour.
function ensureJsExcluded(xslt) {
  if (!/xmlns:js\s*=/.test(xslt)) return xslt;

  return xslt.replace(/<xsl:(?:stylesheet|transform)\b(?:[^>"']|"[^"]*"|'[^']*')*>/, tag => {
    const attr = /(exclude-result-prefixes\s*=\s*)(["'])([^"']*)\2/;
    if (attr.test(tag)) return tag.replace(attr, (_, name, quote, value) => {
      const parts = value.split(/\s+/).filter(Boolean);
      if (!parts.includes('#all') && !parts.includes('js')) parts.push('js');
      return name + quote + parts.join(' ') + quote;
    });
    return tag.replace(/\/?>(?=$)/, end => ' exclude-result-prefixes="js"' + end);
  });
}


root.XSLTCore={rewriteCPICalls,ensureJsExcluded,cpiCallSource};
})(globalThis);
