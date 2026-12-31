import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

test('all bundled examples and XPath hint expressions execute', async ({ page }) => {
  test.setTimeout(180000);
  const report = await page.evaluate(async () => {
    const failures = [];
    let examples = 0, hints = 0;
    for (const [key, ex] of Object.entries(EXAMPLES)) {
      clearConsole(); examples++;
      try {
        if (ex.cat === 'xpath') {
          const doc = new DOMParser().parseFromString(ex.xml, 'application/xml');
          if (doc.querySelector('parsererror')) throw new Error('Invalid XML');
          SaxonJS.XPath.evaluate(ex.xpathExpr, doc, { namespaceContext: BUILTIN_XPATH_NAMESPACES });
          for (const hint of ex.xpathHints || []) {
            hints++;
            const expression = hint.slice(0, hint.lastIndexOf('—')).trim();
            try { SaxonJS.XPath.evaluate(expression, doc, { namespaceContext: BUILTIN_XPATH_NAMESPACES }); }
            catch (error) { failures.push({ key, expression, message: error.message }); }
          }
        } else {
          const validation = validateCPIStructure(ex.xslt);
          if (validation.errors.length) throw new Error(validation.errors.map(error => error.message).join('; '));
          kvData = { headers: (ex.headers || []).map(([name, value]) => ({ name, value })), properties: (ex.properties || []).map(([name, value]) => ({ name, value })) };
          const result = await executeTransform({ xml: ex.xml, xslt: ex.xslt, cpi: true, paramsXPath: buildParamsXPath() });
          if (!result.output) throw new Error('Unexpected empty output');
        }
      } catch (error) { failures.push({ key, message: error.message }); }
    }
    return { examples, hints, failures };
  });
  expect(report.examples).toBeGreaterThanOrEqual(66);
  expect(report.hints).toBeGreaterThan(100);
  expect(report.failures).toEqual([]);
});

test('CPI preserves parameter whitespace and prototype-like header names', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('cpi'); clearConsole();
    eds.xml.setValue('<order><id>42</id></order>');
    kvData = { headers: [{ id: 1, name: 'label', value: '  padded value  ' }, { id: 2, name: 'constructor', value: 'input constructor' }, { id: 3, name: '__proto__', value: 'input prototype' }], properties: [{ id: 4, name: 'toString', value: 'input string' }] };
    renderKV('headers'); renderKV('properties');
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi"><xsl:param name="exchange"/><xsl:param name="label"/><xsl:template match="/"><xsl:value-of select="cpi:setHeader($exchange, &apos;toString&apos;, &apos;computed string&apos;)"/><xsl:value-of select="cpi:setProperty($exchange, &apos;__proto__&apos;, &apos;computed prototype&apos;)"/><result label="{$label}"/></xsl:template></xsl:stylesheet>');
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const result = await page.evaluate(() => ({
    label: new DOMParser().parseFromString(eds.out.getValue(), 'application/xml').documentElement.getAttribute('label'),
    headers: [...document.querySelectorAll('#outHdrRows .kv-row-out')].map(row => [row.querySelector('.kv-k').textContent, row.querySelector('.kv-v').textContent]),
    properties: [...document.querySelectorAll('#outPropRows .kv-row-out')].map(row => [row.querySelector('.kv-k').textContent, row.querySelector('.kv-v').textContent]),
  }));
  expect(result.label).toBe('  padded value  ');
  expect(Object.fromEntries(result.headers)).toEqual(JSON.parse('{"label":"  padded value  ","constructor":"input constructor","__proto__":"input prototype","toString":"computed string"}'));
  expect(Object.fromEntries(result.properties)).toEqual(JSON.parse('{"toString":"input string","__proto__":"computed prototype"}'));
});

test('CPI scanner ignores literal text and rewrites nested calls and AVTs without namespace collisions', async ({ page }) => {
  const report = await page.evaluate(async () => {
    const xslt = [
      '<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" xmlns:js="urn:user-js" xmlns:xdCpi="urn:already-used" exclude-result-prefixes="#all">',
      '<xsl:param name="exchange"/>',
      '<!-- cpi:getHeader() documentation',
      '     cpi:setHeader($exchange, &apos;comment&apos;, &apos;ignored&apos;) -->',
      '<xsl:template match="/">',
      '<xsl:value-of select="cpi:setHeader($exchange, &apos;nested&apos;, concat(&apos;(&apos;, string(order/id), &apos;)&apos;))"/>',
      '<xsl:value-of select="(: cpi:getHeader() (: nested comment :) :) cpi:setProperty($exchange, &apos;entity&apos;, &apos;comma, and )&apos;)"/>',
      '<result write="{cpi:setHeader($exchange, &apos;avt&apos;, &apos;A&apos;)}">',
      '<text><xsl:text>cpi:setHeader($exchange, literal, ignored)</xsl:text></text>',
      '<quoted><xsl:value-of select="&quot;cpi:getHeader()&quot;"/></quoted>',
      '<js:note>Own namespace</js:note>',
      '</result></xsl:template></xsl:stylesheet>',
    ].join(String.fromCharCode(10));
    const validation = validateCPIStructure(xslt);
    const rewritten = XSLTCore.rewriteCPICalls(xslt).rewritten;
    const result = await executeTransform({ xml: '<order><id>42</id></order>', xslt, cpi: true, paramsXPath: ", 'stylesheet-params': map { QName('', 'exchange'): 'exchange' }" });
    const output = new DOMParser().parseFromString(result.output, 'application/xml');
    return { validation, captured: result.captured, text: output.querySelector('text').textContent, quoted: output.querySelector('quoted').textContent, userNamespace: output.getElementsByTagNameNS('urn:user-js', 'note').length, unchangedLines: rewritten.split(String.fromCharCode(10)).length === xslt.split(String.fromCharCode(10)).length };
  });
  expect(report.validation.errors).toEqual([]);
  expect(report.captured).toEqual({ headers: { nested: '(42)', avt: 'A' }, properties: { entity: 'comma, and )' } });
  expect(report.text).toBe('cpi:setHeader($exchange, literal, ignored)');
  expect(report.quoted).toBe('cpi:getHeader()');
  expect(report.userNamespace).toBe(1);
  expect(report.unchangedLines).toBe(true);
});

test('SAP documented XSLT 2.0 purchase-order mapping binds headers and properties', async ({ page }) => {
  await page.evaluate(() => loadExample('sapHeaderPropertyPurchaseOrder'));
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const order = await page.evaluate(() => {
    const doc = new DOMParser().parseFromString(eds.out.getValue(), 'application/xml');
    return { number: doc.querySelector('PurchaseOrderNumber').textContent, quantity: doc.querySelector('Quantity').textContent, price: doc.querySelector('Price').textContent };
  });
  expect(order).toEqual({ number: 'PO-1001', quantity: '3', price: '59.85' });
  await expect(page.locator('#outHdrRows')).toContainText('ModelingBasics-HeaderPropertiesInXSLT');
  await expect(page.locator('#outHdrRows')).toContainText('application/xml');
});

test('xsl:message terminate is an intentional halt with a warning', async ({ page }) => {
  await page.evaluate(() => {
    clearConsole();
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><xsl:message terminate="yes">Expected stop</xsl:message><result/></xsl:template></xsl:stylesheet>');
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Failed', { timeout: 20000 });
  await expect(page.locator('#consoleBody')).toContainText('Expected stop');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
  await expect(page.locator('#consoleBody .log-line[data-type="warn"]').last()).toContainText('terminate="yes"');
});

test('generic lookup example deduplicates keys and skips blanks', async ({ page }) => {
  await page.evaluate(() => loadExample('deduplicatedBatchLookup'));
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const uris = await page.evaluate(() => [...new DOMParser().parseFromString(eds.out.getValue(), 'application/xml').querySelectorAll('uri')].map(node => node.textContent));
  expect(uris).toEqual(["Products('MAT-001')?$select=Product,Description", "Products('MAT-002')?$select=Product,Description"]);
});

test('generic PATCH example sends only one changed field', async ({ page }) => {
  await page.evaluate(() => loadExample('sparseBatchPatch'));
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const report = await page.evaluate(() => {
    const doc = new DOMParser().parseFromString(eds.out.getValue(), 'application/xml');
    return { parts: doc.querySelectorAll('batchChangeSetPart').length, method: doc.querySelector('method').textContent, fields: [...doc.querySelector('body Order').children].map(node => node.localName) };
  });
  expect(report).toEqual({ parts: 1, method: 'PATCH', fields: ['DeliveryDate'] });
});

test('generic exception report ranks rare failures and handles an empty run', async ({ page }) => {
  await page.evaluate(() => loadExample('indexedExceptionReport'));
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const reasons = await page.evaluate(() => [...new DOMParser().parseFromString(eds.out.getValue(), 'application/xml').querySelectorAll('Reason')].map(node => node.textContent));
  expect(reasons).toEqual(['BAD_DATE', 'MISSING_FIELD', 'MISSING_FIELD']);
  await page.evaluate(() => eds.xml.setValue('<Exceptions/>'));
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<Reason>NONE</Reason>');
});

test('same-kind duplicate parameters use the last row and report one accurate warning', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('cpi'); clearConsole();
    kvData = { headers: ['A', 'B', 'C'].map((value, id) => ({ id, name: 'channel', value })), properties: [] };
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:param name="channel"/><xsl:template match="/"><channel><xsl:value-of select="$channel"/></channel></xsl:template></xsl:stylesheet>');
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<channel>C</channel>');
  await expect(page.locator('#consoleBody .log-line[data-type="warn"] .msg')).toHaveText(['Warning: "channel" has duplicate rows — last row used for $channel param']);
});
