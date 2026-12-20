# L080-units

Implements `units.parse` and `units.parse_bytes` with exact BigInt decimal arithmetic matching OPA v1.23.0 (`topdown/units.go`), including SI/IEC suffixes, quote stripping, 10-decimal rounding for non-integer `units.parse` results, truncation toward zero for `units.parse_bytes`, and exact error messages.
