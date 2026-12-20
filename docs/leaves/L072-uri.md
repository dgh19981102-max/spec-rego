# L072-uri

Implements `uri.parse` and `uri.is_valid` matching OPA v1.23.0 and Go 1.27 `net/url.Parse` (including percent-encoding rules, `raw_path` preservation, userinfo/port validation, and bracketed IPv6 literal checks via `netip.ParseAddr` semantics).
