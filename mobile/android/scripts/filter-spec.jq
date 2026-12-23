# Keeps only the operations in $ops, then the component schemas they reach.
def keep_ops: .paths |= (with_entries(.value |= with_entries(select((.value | type) != "object" or ((.value.operationId // "") as $id | ($ops | index($id)) != null) or (.key | IN("get","post","put","patch","delete") | not))) | select([.value | to_entries[] | select(.key | IN("get","post","put","patch","delete"))] | length > 0)));
def refs: [.. | objects | .["$ref"]? // empty | select(startswith("#/components/schemas/")) | ltrimstr("#/components/schemas/")] | unique;
keep_ops
| . as $doc
| ([$doc.paths | refs] | add) as $direct
| (reduce range(0; 5) as $_ ($direct; . + ([.[] as $n | $doc.components.schemas[$n] | refs] | add // []) | unique)) as $used
| .components.schemas |= with_entries(select(.key as $k | $used | index($k)))
| del(.components.securitySchemes) | del(.security)
