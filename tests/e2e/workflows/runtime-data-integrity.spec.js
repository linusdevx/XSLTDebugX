import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

for (const [name, method, output, language] of [
  ['XML text padding', 'xml', '<result>  padded value  </result>', 'xml'],
  ['mixed XML content', 'xml', '<result>Hello <b>world</b>!</result>', 'xml'],
  ['JSON precision and layout', 'text', '  {"id":9007199254740993}\n', 'json'],
  ['fixed-width text', 'text', '  00042  READY  \n', 'plaintext'],
  ['whitespace-only text', 'text', '  \t\n', 'plaintext'],
]) {
  test('execution and download preserve ' + name, async ({ page }) => {
    await page.evaluate(({ method, output }) => {
      setRuntimeProfile('standard');
      eds.xml.setValue('<source/>');
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:output method="' + method + '" indent="no" omit-xml-declaration="yes"/><xsl:template match="/">' + (method === 'xml' ? output : '<xsl:text>' + output + '</xsl:text>') + '</xsl:template></xsl:stylesheet>');
    }, { method, output });
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    expect(await page.evaluate(() => eds.out.getValue())).toBe(output);
    expect(await page.evaluate(() => eds.out.getModel().getLanguageId())).toBe(language);
    const downloaded = page.waitForEvent('download');
    await page.locator('#outDownloadBtn').click();
    const download = await downloaded;
    expect(await readFile(await download.path(), 'utf8')).toBe(output);
  });
}

test('XPath node results retain namespace bindings and text padding when copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(() => eds.xml.setValue('<root xmlns:p="urn:test"><p:item>  padded\u00a0value  </p:item></root>'));
  await page.locator('#xpathInput').fill("//*[local-name()='item']");
  await page.locator('#runBtn').click();
  await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
  const result = page.locator('.xpath-result-content').first();
  await expect(result).toContainText('xmlns:p="urn:test"');
  await page.getByRole('button', { name: 'Copy all results', exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const node = await page.evaluate(text => {
    const doc = new DOMParser().parseFromString(text.replace(/^\[1\] /, ''), 'application/xml');
    return { error: Boolean(doc.querySelector('parsererror')), namespace: doc.documentElement.namespaceURI, value: doc.documentElement.textContent };
  }, copied);
  expect(node).toEqual({ error: false, namespace: 'urn:test', value: '  padded\u00a0value  ' });
});

test('Copy XPath recognizes XML names that match Object prototype keys', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(() => eds.xml.setValue('<root>\n  <constructor>42</constructor>\n  <toString>value</toString>\n  <__proto__/>\n</root>'));
  for (const [line, name] of [[2, 'constructor'], [3, 'toString'], [4, '__proto__']]) {
    await page.bringToFront();
    // Exercise the registered command; feature-crosscheck covers palette UI.
    await page.evaluate(line => {
      eds.xml.setPosition({ lineNumber: line, column: 5 });
      eds.xml.focus();
      return eds.xml.getAction('xd-copy-xpath-indexed').run();
    }, line);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('/root/' + name);
  }
});

for (const mode of ['xslt', 'xpath']) {
  test('ordinary parsererror elements are valid XML in ' + mode + ' mode', async ({ page }) => {
    if (mode === 'xpath') await page.locator('#modeBtnXpath').click();
    await page.evaluate(() => {
      clearConsole();
      eds.xml.setValue('<root><parsererror>ordinary data</parsererror></root>');
      if (modeManager.isXslt) {
        setRuntimeProfile('standard');
        eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
      }
    });
    await expect(page.locator('#xmlValidationBadge')).toContainText('Valid');
    if (mode === 'xpath') await page.locator('#xpathInput').fill('//parsererror');
    await page.locator('#runBtn').click();
    if (mode === 'xslt') {
      await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
      expect(await page.evaluate(() => eds.out.getValue())).toContain('<parsererror>ordinary data</parsererror>');
    } else {
      await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
      await expect(page.locator('#xpathResultsBody')).toContainText('ordinary data');
    }
    await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
  });
}

test('CPI signature validation counts array and map arguments as one argument', async ({ page }) => {
  const errors = await page.evaluate(() => {
    const make = value => '<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi"><xsl:param name="exchange"/><xsl:template match="/"><xsl:value-of select="cpi:setHeader($exchange, &apos;value&apos;, ' + value + ')"/></xsl:template></xsl:stylesheet>';
    return ['[1, 2]', 'map { &apos;a&apos;: 1, &apos;b&apos;: 2 }'].map(value => validateCPIStructure(make(value)).errors);
  });
  expect(errors).toEqual([[], []]);
});

for (const literal of ["It's", 'Note (:', '&quot;Quoted&quot;']) {
  test('CPI calls in AVTs follow literal text: ' + literal, async ({ page }) => {
    await page.evaluate(literal => {
      setRuntimeProfile('cpi');
      eds.xml.setValue('<source/>');
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi"><xsl:param name="exchange"/><xsl:template match="/"><result label="' + literal + ' {cpi:setHeader($exchange, &apos;Captured&apos;, &apos;value&apos;)}"/></xsl:template></xsl:stylesheet>');
      clearConsole();
    }, literal);
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    await expect(page.locator('#outHdrRows .kv-k')).toHaveText('Captured');
    await expect(page.locator('#outHdrRows .kv-v')).toHaveText('value');
    await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
  });
}

test('Standard XSLT accepts user-defined functions with the cpi prefix', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('standard');
    eds.xml.setValue('<source/>');
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="urn:custom-functions" exclude-result-prefixes="cpi"><xsl:output omit-xml-declaration="yes"/><xsl:function name="cpi:double"><xsl:param name="n"/><xsl:sequence select="$n * 2"/></xsl:function><xsl:template match="/"><result><xsl:value-of select="cpi:double(2)"/></result></xsl:template></xsl:stylesheet>');
    clearConsole();
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toBe('<result>4</result>');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
});

test('CPI text templates inherit expand-text and respect literal and CDATA overrides', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('cpi');
    eds.xml.setValue('<source/>');
    eds.xslt.setValue(`<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi" expand-text="yes">
      <xsl:param name="exchange"/>
      <xsl:template match="/"><result>
        <inherited>{cpi:setHeader($exchange, 'Inherited', 'yes')}</inherited>
        <disabled xsl:expand-text="no">{cpi:setHeader($exchange, 'Disabled', 'no')}
          <literal><![CDATA[{cpi:setHeader($exchange, 'LiteralCDATA', 'no')}]]></literal>
          <enabled xsl:expand-text="yes">{cpi:setProperty($exchange, 'Reenabled', 'yes')}
            <cdata><![CDATA[{cpi:setHeader($exchange, 'CDATA', 'yes')}]]></cdata>
          </enabled>
        </disabled>
        <after>{cpi:setHeader($exchange, 'After', 'yes')}</after>
        <escaped>{{cpi:unknown()}}</escaped><quoted>{'cpi:unknown()'}</quoted>
        <!-- {cpi:unknown()} -->
      </result></xsl:template>
    </xsl:stylesheet>`);
    clearConsole();
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  await expect(page.locator('#outHdrRows .kv-k')).toHaveText(['Inherited', 'CDATA', 'After']);
  await expect(page.locator('#outPropRows .kv-k')).toHaveText('Reenabled');
  const output = await page.evaluate(() => eds.out.getValue());
  expect(output).toContain("{cpi:setHeader($exchange, 'Disabled', 'no')}");
  expect(output).toContain("{cpi:setHeader($exchange, 'LiteralCDATA', 'no')}");
  expect(output).toContain('<escaped>{cpi:unknown()}</escaped>');
  expect(output).toContain('<quoted>cpi:unknown()</quoted>');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
});

test('CPI text templates can enable expansion beneath a disabled stylesheet', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('cpi');
    eds.xml.setValue('<source/>');
    eds.xslt.setValue(`<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi" expand-text="no">
      <xsl:param name="exchange"/>
      <xsl:template match="/" expand-text="yes"><result>{cpi:setHeader($exchange, 'Enabled', 'yes')}</result></xsl:template>
    </xsl:stylesheet>`);
    clearConsole();
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  await expect(page.locator('#outHdrRows .kv-k')).toHaveText('Enabled');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
});

async function deferFileReads(page) {
  await page.evaluate(() => {
    window.__pendingFileReads = [];
    window.FileReader = class {
      readAsText() { window.__pendingFileReads.push(this); }
    };
  });
}

test('a delayed file read cannot overwrite the other language mode', async ({ page }) => {
  await page.evaluate(() => eds.xml.setValue('<mapping/>'));
  await page.locator('#modeBtnXpath').click();
  await page.waitForFunction(() => !modeSwitchPending && eds.xml.getModel() === xmlModelXpath);
  await page.evaluate(() => eds.xml.setValue('<query/>'));
  await page.locator('#modeBtnXslt').click();
  await page.waitForFunction(() => !modeSwitchPending && eds.xml.getModel() === xmlModelXslt);
  expect(await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() })))
    .toEqual({ xslt: '<mapping/>', xpath: '<query/>' });
  await deferFileReads(page);
  await page.locator('#uploadXml').setInputFiles({ name: 'delayed.xml', mimeType: 'application/xml', buffer: Buffer.from('<late-file/>') });
  await page.waitForFunction(() => window.__pendingFileReads.length === 1);
  await page.locator('#modeBtnXpath').click();
  await page.waitForFunction(() => !modeSwitchPending && eds.xml.getModel() === xmlModelXpath);
  await page.evaluate(() => window.__pendingFileReads[0].onload({ target: { result: '<late-file/>' } }));
  await expect(page.locator('#consoleBody')).toContainText('editor changed while the file was loading');
  expect(await page.evaluate(() => eds.xml.getValue())).toBe('<query/>');
  await page.locator('#modeBtnXslt').click();
  await page.waitForFunction(() => !modeSwitchPending && eds.xml.getModel() === xmlModelXslt);
  expect(await page.evaluate(() => eds.xml.getValue())).toBe('<mapping/>');
});

test('the latest selected file wins when reads finish out of order', async ({ page }) => {
  await deferFileReads(page);
  for (const name of ['first.xml', 'second.xml']) {
    await page.locator('#uploadXml').setInputFiles({ name, mimeType: 'application/xml', buffer: Buffer.from('<file/>') });
  }
  await page.evaluate(() => window.__pendingFileReads[1].onload({ target: { result: '<second/>' } }));
  await expect.poll(() => page.evaluate(() => eds.xml.getValue())).toBe('<second/>');
  await page.evaluate(() => window.__pendingFileReads[0].onload({ target: { result: '<first/>' } }));
  await expect(page.locator('#consoleBody')).toContainText('editor changed while the file was loading');
  expect(await page.evaluate(() => eds.xml.getValue())).toBe('<second/>');
});
