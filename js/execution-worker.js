// Bundled by scripts/build-worker.mjs. XML and stylesheet data stay in this browser.
import * as xmlDom from '@xmldom/xmldom';
import './transform-core.js';

Object.assign(self, {
  window: self, Node: xmlDom.Node, Document: xmlDom.Document,
  DocumentFragment: xmlDom.DocumentFragment, Element: xmlDom.Element,
  XMLSerializer: xmlDom.XMLSerializer,
  DOMParser: class extends xmlDom.DOMParser {
    constructor() { super({ onError: xmlDom.onErrorStopParsing }); }
  },
});
self.document = new xmlDom.DOMImplementation().createDocument('', '', null);
importScripts('SaxonJS2.js');

const stringValue = value => {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(stringValue).join('');
  if (typeof value === 'object' && 'textContent' in value) return value.textContent ?? '';
  return String(value);
};

self.onmessage = event => {
  // Dedicated-worker messages normally have an empty origin. Validate any
  // explicit sender origin while preserving that private parent/worker channel.
  if (event.origin && event.origin !== 'null' && event.origin !== self.location.origin) {
    self.postMessage({ error: { message: 'Worker rejected an unexpected message origin.' } });
    return;
  }
  const { data } = event;
  const captured = { headers: Object.create(null), properties: Object.create(null) };
  const originalLog = console.log;
  console.log = (...args) => {
    if (typeof args[0] === 'string' && args[0].startsWith('xsl:message: ')) {
      const message = args[0].slice(13);
      self.postMessage({ message });
    }
  };
  try {
    let { rewritten, hasCPI } = data.cpi
      ? XSLTCore.rewriteCPICalls(data.xslt)
      : { rewritten: data.xslt, hasCPI: false };
    if (hasCPI) {
      self.cpiSetHeader = (_exchange, name, value) => { captured.headers[stringValue(name)] = stringValue(value); return ''; };
      self.cpiSetProperty = (_exchange, name, value) => { captured.properties[stringValue(name)] = stringValue(value); return ''; };
    }
    const start = performance.now();
    const output = SaxonJS.XPath.evaluate(`transform(map {
      'stylesheet-text': $xslt, 'source-node': parse-xml($xml),
      'delivery-format': 'serialized' ${data.paramsXPath}
    })?output`, [], { params: { xslt: rewritten, xml: data.xml } });
    self.postMessage({ output, captured, elapsed: (performance.now() - start).toFixed(1), hasCPI });
  } catch (error) {
    self.postMessage({ error: {
      message: error.message || String(error), name: error.name,
      xsltModule: error.xsltModule, xsltLineNr: error.xsltLineNr,
      errorObject: { value: typeof error.errorObject?.value === 'string' ? error.errorObject.value : '' },
    } });
  } finally {
    console.log = originalLog;
    delete self.cpiSetHeader;
    delete self.cpiSetProperty;
  }
};
