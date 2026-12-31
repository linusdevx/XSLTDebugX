import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

for (const mode of ['xslt', 'xpath']) {
  test('Format XML preserves the other mode and Undo in ' + mode, async ({ page }) => {
    await page.evaluate(() => {
      xmlModelXslt.setValue('<mapping><item>1</item></mapping>');
      xmlModelXpath.setValue('<query><item>2</item></query>');
    });
    if (mode === 'xpath') await page.locator('#modeBtnXpath').click();
    const before = await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() }));
    await page.getByRole('button', { name: 'Format XML', exact: true }).click();
    const after = await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() }));
    expect(after[mode]).toContain('\n');
    expect(after[mode === 'xslt' ? 'xpath' : 'xslt']).toBe(before[mode === 'xslt' ? 'xpath' : 'xslt']);
    await page.evaluate(() => eds.xml.getModel().undo());
    expect(await page.evaluate(() => eds.xml.getValue())).toBe(before[mode]);
  });
}

test('Format and Minify retain leaf text, mixed content, CDATA and xml:space', async ({ page }) => {
  const fixtures = ['<token> A </token>', '<p>hello <b/> world</p>', '<root xml:space="preserve"><a/> <b/></root>', '<root><![CDATA[a  b\n c]]></root>', '<space>  </space>'];
  for (const source of fixtures) {
    await page.evaluate(source => eds.xml.setValue(source), source);
    await page.getByRole('button', { name: 'Format XML', exact: true }).click();
    expect(await page.evaluate(() => eds.xml.getValue())).toBe(source);
    await page.evaluate(() => eds.xml.getAction('xd-minify-xml').run());
    expect(await page.evaluate(() => eds.xml.getValue())).toBe(source);
  }
});

test('Format and Minify XSLT preserve whitespace-only xsl:text at execution', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('standard'); eds.xml.setValue('<root/>');
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:output method="text"/><xsl:template match="/"><xsl:text>  </xsl:text></xsl:template></xsl:stylesheet>');
  });
  await page.getByRole('button', { name: 'Format XSLT', exact: true }).click();
  await page.evaluate(() => eds.xslt.getAction('xd-minify-xslt').run());
  expect(await page.evaluate(() => eds.xslt.getValue())).toContain('<xsl:text>  </xsl:text>');
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toBe('  ');
});

for (const prefix of ['constructor', 'toString', '__proto__']) {
  test('detects and evaluates a valid ' + prefix + ' namespace prefix', async ({ page }) => {
    await page.locator('#modeBtnXpath').click();
    await page.evaluate(prefix => eds.xml.setValue('<' + prefix + ':root xmlns:' + prefix + '="urn:test"><' + prefix + ':item>42</' + prefix + ':item></' + prefix + ':root>'), prefix);
    await page.locator('#xpathNamespaces summary').click();
    await expect(page.getByRole('textbox', { name: 'Namespace prefix', exact: true })).toHaveValue(prefix);
    await page.locator('#xpathInput').fill('/' + prefix + ':root/' + prefix + ':item');
    await page.locator('#runBtn').click();
    await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
    await expect(page.locator('#xpathResultsBody')).toContainText('42');
  });
}

test('CPI snippet insertion retains a spaced root namespace and the insertion location', async ({ page }) => {
  await page.evaluate(async () => {
    eds.xslt.setValue('<!-- xmlns:cpi="urn:documentation" -->\n<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi = "http://sap.com/it/">\n  <xsl:param name="exchange"/>\n  <xsl:template match="/">\n\n  </xsl:template>\n</xsl:stylesheet>');
    eds.xslt.setPosition({ lineNumber: 5, column: 1 });
    await eds.xslt.getAction('snip-cpi-set-header').run();
  });
  const result = await page.evaluate(() => {
    const doc = new DOMParser().parseFromString(eds.xslt.getValue(), 'application/xml');
    return { errors: doc.getElementsByTagName('parsererror').length, namespace: doc.documentElement.lookupNamespaceURI('cpi'), calls: doc.getElementsByTagNameNS('http://www.w3.org/1999/XSL/Transform', 'template')[0]?.getElementsByTagNameNS('http://www.w3.org/1999/XSL/Transform', 'value-of').length };
  });
  expect(result).toEqual({ errors: 0, namespace: 'http://sap.com/it/', calls: 1 });
});

test('rapid example choices run only the latest case and await its output', async ({ page }) => {
  await page.evaluate(() => Promise.all([loadExample('identityTransform'), loadExample('sparseBatchPatch')]));
  await expect(page.locator('#currentItemTitle')).toHaveText('Sparse Batch PATCH Payload');
  await expect(page.locator('#outputRunStatus')).toContainText('Completed');
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<method>PATCH</method>');
});

test('special namespace evaluation preserves query text, literals, URI names and alias collisions', async ({ page }) => {
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(() => eds.xml.setValue('<__proto__:root xmlns:__proto__="urn:__proto__:test" xmlns:xdProto="urn:other" xmlns:xdProto_="urn:other"><__proto__:item __proto__:id="A">42</__proto__:item></__proto__:root>'));
  await page.locator('#xpathNamespaces summary').click();
  await page.getByRole('button', { name: 'Detect from XML', exact: true }).click();
  const queries = [
    ['count(/Q{urn:__proto__:test}root) + count(/__proto__:root)', '2'],
    ['string(child::__proto__:root/__proto__:item/@__proto__:id)', 'A'],
    ["concat(string(/__proto__:root/__proto__:item),' __proto__:literal ', \"__proto__:double\", 'it''s __proto__:escaped', (: outer (: __proto__:nested :) :) '')", "42 __proto__:literal __proto__:doubleit's __proto__:escaped"],
    ['count(/__proto__:root)+count(/xdProto:root)+count(/xdProto_:root)', '1'],
  ];
  for (const [query, expected] of queries) {
    await page.locator('#xpathInput').fill(query);
    await page.locator('#runBtn').click();
    await expect(page.locator('.xpath-result-content')).toHaveText(expected);
    await expect(page.locator('#xpathInput')).toHaveValue(query);
    expect(await page.evaluate(() => _xpathHistory[0])).toBe(query);
  }
  await page.locator('#xpathInput').fill('count(/__proto__:root)+count(/xdProto__:root)');
  await page.locator('#runBtn').click();
  await expect(page.locator('#xpathMatchCount')).toHaveText('Error');
});
