# The spec the Swift generator reads: docs/reference/openapi.json, patched
# where the generator, or the spec itself, cannot say what the server does.
# scripts/generate.sh applies it. Each patch says why it is here. Remove a
# patch when the backend's spec says the same thing.

def request($path; $method):
  .paths[$path][$method].requestBody.content["application/json"].schema;

# A JSON object whose keys the server reads but the spec does not list.
def open_object: {type: ["object", "null"], additionalProperties: {}};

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

# The server stores a studio route's geojson as sent and has no rule for its
# `type`, but a draft read back must have one. Let the request carry it, and
# read a draft that another client stored without it.
| request("/v1/transit/studio/routes"; "post").properties.geojson
    |= (.properties.type = {type: "string", enum: ["FeatureCollection"]} | .required += ["type"])
| request("/v1/transit/studio/routes/{id}"; "put").properties.geojson
    |= (.properties.type = {type: "string", enum: ["FeatureCollection"]})
| .components.schemas.RouteDraft.properties.geojson.required -= ["type"]

# PHP builds the photos array only from parts named `photos[]`. The config's
# nameOverrides keeps the Swift name `photos`.
| .paths["/v1/places"].post.requestBody.content["multipart/form-data"].schema
    |= (.properties |= with_entries(if .key == "photos" then .key = "photos[]" else . end)
      | .required |= map(if . == "photos" then "photos[]" else . end))
