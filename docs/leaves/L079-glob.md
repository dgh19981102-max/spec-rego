# L079-glob

Implements `glob.match` and `glob.quote_meta` matching OPA v1.23.0 (`gobwas/glob` semantics) using a linear-time NFA matcher, with exact delimiter handling (`null` = no delimiter, `[]` = default `.`), character classes, nested braces, escapes, and syntax errors.
