# The spec the Swift generator reads: docs/reference/openapi.json, patched
# where the generator, or the spec itself, cannot say what the server does.
# scripts/generate.sh applies it. Each patch says why it is here. Remove a
# patch when the backend's spec says the same thing.

def request($path; $method):
  .paths[$path][$method].requestBody.content["application/json"].schema;

# A JSON object whose keys the server reads but the spec does not list.
def open_object: {type: ["object", "null"], additionalProperties: {}};

# A GeoJSON request body that must say what it is: a FeatureCollection of
# Features. The patch near the end of this file says why.
def typed_geojson:
  .properties.type = {type: "string", enum: ["FeatureCollection"]}
  | .required = ((.required // []) + ["type"] | unique)
  | .properties.features.items
      |= (.properties.type = {type: "string", enum: ["Feature"]}
        | .required = ((.required // []) + ["type"] | unique));

# The generator rejects `null` inside an integer enum (a nullable query
# parameter such as prayer-times `method`). The parameter stays optional,
# which is how the app leaves it out.
walk(if type == "object" and (.enum | type) == "array"
    and ((.type == "integer") or ((.type | type) == "array" and (.type | index("integer"))))
  then .enum |= map(select(. != null)) else . end)

# A value declared as a constant becomes a one-case enum, and the whole call
# throws when the server sends anything else. Three kinds are not constants:
# a header whose directives the server writes in another order (Cache-Control
# on /v1/promises/options is `max-age=300, public` for `public, max-age=300`),
# a message, which is display text an endpoint has more than one of, and the
# two settings /v1/promises/options reports. `code` is an enum and stays.
| .paths[][] |= (if type == "object" and has("responses")
    then .responses[] |= (if type == "object"
      then (if has("headers")
          then .headers[] |= (if type == "object" and has("schema") then .schema |= del(.const, .enum) else . end)
          else . end)
        | walk(if type == "object" and (.properties | type) == "object"
            then .properties |= with_entries(
              if (.key == "message" or .key == "due_soon_days" or .key == "earliest_statement_date")
                and (.value | type) == "object"
              then .value |= del(.const) else . end)
            else . end)
      else . end)
    else . end)

# The generator drops a property typed `anyOf [X, null]` (the draft that
# POST /v1/transit/studio/routes returns). Read it as an optional X.
| walk(if type == "object" and (.properties | type) == "object"
    then reduce (.properties | to_entries[]
        | select((.value | type) == "object" and (.value.anyOf | type) == "array"
          and (.value.anyOf | length) == 2 and (.value.anyOf | any(. == {type: "null"})))
        | .key) as $key
      (.; .properties[$key] = (.properties[$key].anyOf | map(select(. != {type: "null"}))[0])
        | if has("required") then .required -= [$key] else . end)
    else . end)

# Laravel's `array` rule is documented as a list of strings. The server reads
# these five as objects, and the response side of the spec says so.
| request("/v1/board"; "put").properties.document.properties.dashboards.items.properties.widgets.items.properties.c
    = {type: "object", additionalProperties: {}}
| request("/v1/suggestions/{module}"; "post").properties.payload = open_object
| request("/v1/transit/studio/routes"; "post").properties.geojson.properties.features.items.properties.properties = open_object
| request("/v1/transit/studio/routes/{id}"; "put").properties.geojson.properties.features.items.properties.properties = open_object
| request("/v1/user/settings"; "patch").properties.settings.properties.prayerLog
    = {type: ["object", "null"], additionalProperties: {type: ["object", "null"], additionalProperties: {type: "boolean"}}}

# The server stores a studio route's geojson as sent and has no rule for a
# `type`. The website's editor reads a draft only as a FeatureCollection of
# Features (normalizeFeatureCollection in Components/map/geo.ts) and drops
# the rest, so a draft saved without the two types opens empty there. A
# request must carry both. A draft that another client stored without the
# collection's type is still read.
| request("/v1/transit/studio/routes"; "post").properties.geojson |= typed_geojson
| request("/v1/transit/studio/routes/{id}"; "put").properties.geojson |= typed_geojson
| .components.schemas.RouteDraft.properties.geojson.required -= ["type"]

# PHP builds the photos array only from parts named `photos[]`. The config's
# nameOverrides keeps the Swift name `photos`.
| .paths["/v1/places"].post.requestBody.content["multipart/form-data"].schema
    |= (.properties |= with_entries(if .key == "photos" then .key = "photos[]" else . end)
      | .required |= map(if . == "photos" then "photos[]" else . end))

# A 422 the server makes with abort(422, message) has no `errors` (the board's
# size refusal, `{message, code}`). Required, the generated client throws in
# place of the 422 case, and the message never reaches the person.
| .components.responses.ValidationException.content["application/json"].schema.required -= ["errors"]

# The iOS app does not render ministry hierarchy or /gov-web compliance summaries
# yet and ignores unknown JSON keys via Codable. Strip these response fields from
# the iOS generator's copy until mobile/ios adds UI for them on macOS.
| .paths["/v1/ministries/{slug}"].get.responses["200"].content["application/json"].schema.properties.data
    |= (del(.properties.hierarchy, .properties.gov_web)
        | if has("required") then .required -= ["hierarchy", "gov_web"] else . end)
| .paths["/v1/governorates/{id}"].get.responses["200"].content["application/json"].schema.properties.data
    |= (del(.properties.govWeb, .properties.universities)
        | if has("required") then .required -= ["govWeb", "universities"] else . end)

# The iOS app does not render directory SSoT link/projection provenance fields
# yet and ignores unknown JSON keys via Codable. Strip these additive fields
# from the iOS generator's copy until mobile/ios adds UI for them on macOS.
| .paths["/v1/abroad/countries/{slug}"].get.responses["200"].content["application/json"].schema.properties.data.properties.resources.items
    |= (del(.properties.official_entity_id)
        | if has("required") then .required -= ["official_entity_id"] else . end)
| .paths["/v1/abroad/resources"].get.responses["200"].content["application/json"].schema.properties.data.items
    |= (del(.properties.official_entity_id)
        | if has("required") then .required -= ["official_entity_id"] else . end)
| .paths["/v1/sites"].get.responses["200"].content["application/json"].schema.properties.data.items
    |= (del(.properties.source, .properties.source_id)
        | if has("required") then .required -= ["source", "source_id"] else . end)
| .paths["/v1/sites/{slug}"].get.responses["200"].content["application/json"].schema.properties.data
    |= (del(.properties.source, .properties.source_id)
        | if has("required") then .required -= ["source", "source_id"] else . end)
| .paths["/v1/phonebook"].get.responses["200"].content["application/json"].schema.properties.data.properties.entries.items
    |= (del(.properties.governorate_id, .properties.official_entity_id)
        | if has("required") then .required -= ["governorate_id", "official_entity_id"] else . end)
| .paths["/v1/syofficial"].get.responses["200"].content["application/json"].schema.properties.data.properties.entities.items
    |= (del(.properties.governorate_id)
        | if has("required") then .required -= ["governorate_id"] else . end)
| .paths["/v1/govtcvs/{slug}"].get.responses["200"].content["application/json"].schema.properties.data
    |= (del(.properties.syofficial_category_id)
        | if has("required") then .required -= ["syofficial_category_id"] else . end)
| .components.schemas.Candidate
    |= (del(.properties.govt_official_id)
        | if has("required") then .required -= ["govt_official_id"] else . end)
