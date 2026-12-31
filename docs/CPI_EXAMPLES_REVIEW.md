# CPI simulation and example review

The catalog contains **66 examples and 225 XPath hint expressions**. A local Chromium audit executed all current fixtures and hints successfully against the local engine. The integrated production build also has nine regression cases in tests/e2e/workflows/cpi-examples-audit.spec.js; these should run with the final build gate.

## CPI corrections

- Header/property values retain whitespace when injected into same-name xsl:param values.
- Capture and pass-through dictionaries preserve valid names such as constructor, toString and __proto__.
- CPI call detection examines executable XPath attributes and attribute value templates, ignoring XML documentation, text, quoted XPath strings, XML-encoded quotes and nested XPath comments. A private collision-free JavaScript prefix preserves namespaces already owned by the user's stylesheet, and rewriting preserves source line counts.
- Duplicate names in one panel report last-row precedence accurately, once per name. A header/property collision still reports property precedence.
- Error-location explanation lines are informational; the primary validation/runtime failure remains one error. Starting a transform no longer resets the badge while keeping historical errors in the console.

The simulator uses the documented cpi:setHeader / cpi:setProperty calls with $exchange and namespace http://sap.com/it/. Reads use same-name parameters. This browser implementation is a local simulation, not a complete SAP runtime.

CPI preprocessing currently expects the conventional xsl and cpi prefixes used by the examples. Alternate namespace prefixes for CPI calls are not rewritten.

## Example corrections and additions

The existing let-expression example incorrectly multiplied a sequence of prices by a sequence of quantities. It now computes each item total before summing. Its hint expressions also use valid nested XPath for/let syntax. The namespace inspection hint selects the first matching Amount globally, avoiding a multi-node cardinality error. Standalone XPath formatting hints use supported numeric rounding instead of relying on an unavailable Saxon-JS default decimal format.

Added examples:

1. **SAP Guide: Headers to Purchase Order** follows SAP's supplied header/property mapping pattern: orderid, quantity, $exchange, Products/Product input and computed context/content-type headers. It uses XSLT 2.0 and explicit decimal conversion because browser-injected parameters are strings; the unmodified SAP expression Price * $quantity is not accepted by Saxon-JS with a string parameter. The fixture produces order PO-1001, quantity 3 and item price 59.85 without an external OData request.
2. **Default Namespace with EQNames** demonstrates XPath 3.1 Q{uri} names without manually binding prefixes.
3. **Deduplicated OData Batch Lookup** produces one relative GET request per unique nonblank key.
4. **Sparse Batch PATCH Payload** omits unchanged/empty fields and skips unready records.
5. **Exception Report with Indexed Counts** ranks rare failures first with xsl:key and emits an explicit empty-report row.

The local integration-project scan enumerated 228 XML/XSLT/text candidates and found 53 stylesheet files, including a text-file stylesheet, with 48 byte-distinct versions. Existing batch correlation, full-load flattening, enrichment and cleanup patterns were compared with the catalog. The three new generic integration patterns use entirely synthetic fixtures; original project files, business records and endpoints were not copied or modified.
