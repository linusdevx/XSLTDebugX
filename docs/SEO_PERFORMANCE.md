# SEO and loading review

The app keeps a concise search title, descriptive social metadata, and one WebApplication schema with accurate browser and CDN requirements. Its visible logo is the page heading. Hidden keyword-heavy copy and duplicate same-URL breadcrumbs were removed.

The public [getting-started guide](../guide.html) is a standalone, readable page without JavaScript, linked from the workspace and included in the sitemap. It explains XSLT, XPath namespaces, CPI parameters and extension functions, local persistence, backups and sharing. It distinguishes local execution from guaranteed offline loading and explains the simulation's practical limits. It uses TechArticle metadata rather than promising FAQ rich-result eligibility.

Cloudflare Pages preview builds (a non-main CF_PAGES_BRANCH) receive noindex metadata and an X-Robots-Tag response header. Production canonical URLs remain the main deployment. Production robots.txt retains its sitemap; preview robots.txt omits it. Sitemap and article dates derive from the build's git revision.

## Loading and caching

Vendor and app scripts use ordered defer loading so HTML parsing can display the loading shell without waiting for the engine script to execute. The Google font stylesheet loads without blocking the initial render; fonts trigger Monaco remeasurement after loading.

Saxon-JS, fflate and the execution worker have content-hashed filenames. The app references its worker's hash, and the worker references the same engine hash as the page. These assets can safely use one-year immutable Cloudflare caching without serving a different worker or engine revision after a deployment. HTML stays fresh. The source-development paths are unchanged.

These are loading and cache improvements, not a measured promise of faster transforms or better search ranking. The transformation engine and local-only architecture are unchanged.

## Verification

The SEO/loading browser spec passes for metadata and initialization, the guide without JavaScript, sitemap coverage, fingerprinted asset availability, worker-to-engine references and the Cloudflare header configuration. Both production and dev-preview builds were checked: production remains indexable; preview app/guide metadata, response headers and robots configuration prevent duplicate indexing. Metadata parsing, JavaScript syntax and whitespace checks pass. Site preview images show the current UI with a synthetic purchase-order mapping.
