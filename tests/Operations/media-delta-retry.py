import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import textwrap

root = Path(__file__).resolve().parents[2]
workflow = (root / ".github/workflows/production-media-delta.yml").read_text()
program = textwrap.dedent(workflow.split("program=$(cat <<'PHP'\n", 1)[1].split("\n            PHP", 1)[0])
source_probe = textwrap.dedent(workflow.split("probe=$(cat <<'PHP'\n", 1)[1].split("\n            PHP", 1)[0])
verifier = root / "deploy/production/media-writer-verify-destination.sh"
release_helper = root / "deploy/production/media-writer-release.sh"
source_endpoint = "https://d9fdae5f330dc2177f98aecf7725ce71.r2.cloudflarestorage.com"
target_endpoint = "https://d69c5af248d8b85a46b531ad9a43f830.r2.cloudflarestorage.com"

transport = r"""<?php
namespace Illuminate\Support\Facades;
final class Http {
    static function acceptJson(): self { return new self; }
    function timeout($seconds): self { return $this; }
    function withoutRedirecting(): self { return $this; }
    function post($url): self {
        if ($url !== 'http://127.0.0.1:8080/api/v1/account/avatar') throw new \RuntimeException('Unexpected gate probe');
        return $this;
    }
    function status(): int { return getenv('FIXTURE_OPEN_GATE') ? 401 : 503; }
    function header($name): string { return $name === 'Retry-After' ? '5' : ''; }
}
final class Storage {
    static function disk(string $disk): self {
        if ($disk !== 'r2') throw new \RuntimeException('Unexpected probe disk');
        return new self;
    }
    function getClient(): object {
        return new class {
            private array $request;
            function createMultipartUpload(array $request): array {
                if ($request['Bucket'] !== 'syrianzone-media' || ! preg_match('#^_handover-probe/[a-f0-9]{32}$#D', $request['Key'])) {
                    throw new \RuntimeException('Unexpected probe target');
                }
                if (getenv('FIXTURE_WRITE_DENIED')) throw new \RuntimeException('Write denied');
                $this->request = $request + ['UploadId' => 'fixture-upload'];
                return ['UploadId' => 'fixture-upload'];
            }
            function uploadPart(array $request): void {
                if ($request !== $this->request + ['PartNumber' => 1, 'Body' => 'media writer probe']) {
                    throw new \RuntimeException('Unexpected probe part');
                }
                if (getenv('FIXTURE_PART_FAILED')) throw new \RuntimeException('Upload failed');
            }
            function abortMultipartUpload(array $request): void {
                if ($request !== $this->request || getenv('FIXTURE_ABORT_FAILED')) {
                    throw new \RuntimeException('Abort failed');
                }
                file_put_contents('probe-aborted', 'yes');
            }
        };
    }
}
namespace GuzzleHttp\Promise;
final class Utils {
    static function unwrap(array $responses): array { return $responses; }
}
namespace Aws;
final class Middleware {
    static function mapRequest(callable $map): callable { return $map; }
}
namespace Aws\Exception;
final class AwsException extends \RuntimeException {
    function getStatusCode(): int { return 429; }
}
namespace Aws\S3;
final class S3Client {
    private int $listCalls = 0;
    private string $side;
    function __construct(array $settings) {
        $this->side = match ($settings['endpoint']) {
            getenv('R2_SOURCE_ENDPOINT') => 'source',
            getenv('FIXTURE_TARGET_ENDPOINT') => 'target',
        };
        $readOnly = $this->side === 'source' || getenv('MEDIA_DELTA_PHASE') === 'baseline';
        $identity = 'test-'.$this->side.($readOnly ? '-read' : '-write');
        if ($settings['credentials'] !== ['key'=>$identity.'-id', 'secret'=>$identity.'-secret']) throw new \RuntimeException('Unexpected credentials');
        if (($settings['retries'] ?? null) !== ($readOnly ? null : 0)) throw new \RuntimeException('Unexpected SDK retry settings');
        if ($this->side === 'target' && getenv('MEDIA_DELTA_PHASE') === 'final') throw new \RuntimeException('Final opened target');
    }
    function getHandlerList(): object {
        return new class {
            function prependSign(callable $middleware, string $name): void {}
        };
    }
    function state(): array { return json_decode(file_get_contents($this->side.'.json'), true); }
    function etag($body): string {
        $multipart = $this->side === 'source' && getenv('FIXTURE_MULTIPART_SOURCE');
        return '"'.md5($body).($multipart ? '-2' : '').'"';
    }
    function getPaginator($operation, $params): array {
        if ($operation !== 'ListObjectsV2' || $params !== ['Bucket' => 'syrianzone-media']) throw new \RuntimeException('Wrong inventory');
        $this->listCalls++;
        if ($this->listCalls === 1 && $this->side === 'target' && getenv('FIXTURE_DESTINATION_THROTTLE')) {
            throw new \Aws\Exception\AwsException('Fixture HTTP 429');
        }
        $rows = [];
        foreach ($this->state() as $key => $object) $rows[] = ['Key'=>$key, 'Size'=>strlen($object['body']), 'ETag'=>$this->etag($object['body'])];
        if ($this->listCalls > 1 && $this->side === 'source' && getenv('FIXTURE_BASELINE_DRIFT')) {
            array_pop($rows);
        }
        return [['Contents'=>$rows]];
    }
    function headObject(array $attrs): array {
        if (getenv('MEDIA_DELTA_PHASE') === 'final') throw new \RuntimeException('Final used HEAD');
        $object = $this->state()[$attrs['Key']];
        if ($attrs['IfMatch'] !== $this->etag($object['body'])) throw new \RuntimeException('Missing HEAD version check');
        return ['Metadata'=>$object['metadata']] + ($object['headers'] ?? []);
    }
    function headObjectAsync(array $attrs): array { return $this->headObject($attrs); }
    function getObject(array $attrs): array {
        return $this->headObject($attrs) + ['Body'=>new class($this->state()[$attrs['Key']]['body']) {
            public function __construct(private string $data) {}
            function eof(): bool { return $this->data === ''; }
            function read(int $size): string {
                $chunk = substr($this->data, 0, $size);
                $this->data = substr($this->data, $size);
                return $chunk;
            }
            function close(): void {}
        }];
    }
    function putObject(array $attrs): array {
        if ($this->side !== 'target') throw new \RuntimeException('Wrote to source');
        if (getenv('MEDIA_DELTA_PHASE') === 'baseline') throw new \RuntimeException('Baseline attempted a write');
        $items = $this->state();
        $key = $attrs['Key'];
        $previous = $items[$key] ?? null;
        $records = file(getenv('FIXTURE_WRITE_JOURNAL'), FILE_IGNORE_NEW_LINES);
        $intent = json_decode(end($records), true);
        if ($intent !== [$previous === null ? 'create' : 'replace', $key]) {
            throw new \RuntimeException('Expected a recorded PUT');
        }
        if ($previous ? ($attrs['IfMatch'] ?? null) !== $this->etag($previous['body']) : ($attrs['IfNoneMatch'] ?? null) !== '*') {
            throw new \RuntimeException('Missing conditional write');
        }
        if ($key === getenv('FIXTURE_PENDING_PUT')) throw new \RuntimeException('Timed out before the write appeared');
        $body = stream_get_contents($attrs['Body']);
        $items[$key] = ['body'=>$body,'metadata'=>$attrs['Metadata'] ?? []];
        $headers = array_intersect_key($attrs, array_flip(['CacheControl', 'ContentDisposition']));
        if ($key === getenv('FIXTURE_STALE_METADATA')) $headers['CacheControl'] = 'stale';
        if ($headers !== []) $items[$key]['headers'] = $headers;
        file_put_contents('target.json', json_encode($items));
        if ($key === getenv('FIXTURE_LOST_RESPONSE')) throw new \RuntimeException('Lost response after committed write');
        return ['ETag'=>$this->etag($body)];
    }
}
"""
bootstrap = """<?php
function config($key) {
    return match ($key) {
        'filesystems.media_disk' => 'r2',
        'filesystems.media_writer_gate' => getenv('FIXTURE_GATE_DIR'),
        'filesystems.legacy_media_disk' => getenv('FIXTURE_NO_LEGACY') ? null : 'r2-legacy',
        'filesystems.disks.r2-legacy' => ['bucket'=>'syrianzone-media','endpoint'=>getenv('R2_SOURCE_ENDPOINT')],
        'filesystems.disks.r2-backups' => ['bucket'=>'syrianzone-backups','endpoint'=>getenv('FIXTURE_BACKUP_ENDPOINT') ?: getenv('R2_SOURCE_ENDPOINT')],
        default => ['bucket'=>'syrianzone-media','endpoint'=>getenv('FIXTURE_CURRENT_ENDPOINT'), 'url'=>'https://media.syrian.zone'],
    };
}
return new class {
    function make($key) { return $this; }
    function bootstrap() {}
};
"""

def obj(body, **headers):
    value = {"body": body, "metadata": {"owner": "fixture"}}
    return value | {"headers": headers} if headers else value

def versions(objects):
    return {key: [len(value["body"]), '"' + hashlib.md5(value["body"].encode()).hexdigest() + '"']
            for key, value in objects.items()}

with tempfile.TemporaryDirectory(prefix="media-delta-fixture-") as name:
    fixture = Path(name)
    (fixture / "vendor").mkdir()
    (fixture / "bootstrap").mkdir()
    (fixture / "vendor/autoload.php").write_text(transport)
    (fixture / "bootstrap/app.php").write_text(bootstrap)
    commands = fixture / "bin"
    commands.mkdir()
    (commands / "docker").write_text("""#!/bin/sh
set -eu
case "$1" in
    inspect)
        case "$4" in
            syrianzone-app-blue) printf '%s\\n' "${FIXTURE_SOURCE_RUNNING:-false}" ;;
            syrianzone-app-green)
                case "$3" in
                    *Mounts*) printf '%s\\n' "${FIXTURE_MOUNTED_RELEASE:-}" ;;
                    *Config.Image*) printf 'ghcr.io/syrianzone/syrianzone:%s\\n' "$FIXTURE_RUNNING_RELEASE" ;;
                    *Health.Status*) printf 'healthy\\n' ;;
                    *) exit 1 ;;
                esac
                ;;
            *) exit 1 ;;
        esac
        ;;
    exec)
        test "$2:$3:$4:$5" = '-i:--user:www-data:syrianzone-app-green'
        shift 5
        exec "$@"
        ;;
    *) exit 1 ;;
esac
""")
    (commands / "curl").write_text("#!/bin/sh\nprintf 'OK\\n'\n")
    for command in commands.iterdir():
        command.chmod(0o755)
    release = "a" * 40
    (fixture / "active-container").write_text("syrianzone-app-green\n")
    (fixture / "deploy.log").write_text(f"2026-01-01T00:00:00Z deployed {release} (green)\n")
    journal = fixture / "write-journal"
    journal.touch()
    copy_journals = fixture / "copy-journals"
    copy_journals.mkdir()
    for part in range(6):
        (copy_journals / str(part)).touch()

    def write(side, state):
        (fixture / (side + ".json")).write_text(json.dumps(state))

    def target():
        return json.loads((fixture / "target.json").read_text())

    def run(env, data, status, *arguments):
        phase = env["MEDIA_DELTA_PHASE"]
        credentials = "test-source-read-id\ntest-source-read-secret\n"
        if phase != "final":
            target_scope = "read" if phase == "baseline" else "write"
            credentials += f"test-target-{target_scope}-id\ntest-target-{target_scope}-secret\n"
        if phase == "handover":
            arguments = (copy_journals, "6", journal)
            env = env | {"FIXTURE_WRITE_JOURNAL": str(journal)}
        elif phase == "baseline":
            arguments = (copy_journals, "6")
        elif phase == "copy":
            part, workers = arguments or ("0", "1")
            partition_journal = copy_journals / part
            partition_journal.touch(exist_ok=True)
            arguments = (part, workers, partition_journal)
            env = env | {"FIXTURE_WRITE_JOURNAL": str(partition_journal)}
        result = subprocess.run(["php", "-r", program, "--", phase, *arguments], cwd=fixture, env=env,
                                input=credentials + data, text=True, capture_output=True)
        assert result.returncode == status, result.stderr
        assert all(secret not in result.stderr + result.stdout for secret in credentials.splitlines())
        return result

    env = os.environ | {"R2_SOURCE_ENDPOINT": source_endpoint, "FIXTURE_CURRENT_ENDPOINT": source_endpoint,
                        "MEDIA_DELTA_PHASE": "handover", "FIXTURE_TARGET_ENDPOINT": target_endpoint}
    base = {"manifest": obj("A"), "independent": obj("A"), "deleted": obj("A")}
    source = base | {"manifest": obj("B")}
    snapshot = {"destination_endpoint": target_endpoint, "source": versions(base), "destination": versions(base)}
    data = "ab" * 32 + "\n" + json.dumps(snapshot)
    write("source", source)
    write("target", base)

    copy = env | {"MEDIA_DELTA_PHASE": "copy"}
    write("target", {})
    assert json.loads(run(copy, "", 0).stderr.splitlines()[-1])["created"] == len(source)
    assert target() == source
    partial = {"manifest": obj("destination edit")}
    write("target", partial)
    assert "A previously attempted private copy is missing" in run(copy, "", 1).stderr
    assert target() == partial
    (copy_journals / "0").write_text("")
    assert json.loads(run(copy, "", 0).stderr.splitlines()[-1])["created"] == len(source) - 1
    assert target() == source | partial
    assert json.loads(run(copy, "", 0).stderr.splitlines()[-1])["created"] == 0
    partitioned = {f"sample-{number}": obj(f"bytes-{number}") for number in range(42)}
    write("source", partitioned)
    write("target", {})
    run(copy, "", 1, "6", "6")
    assert target() == {}
    copied = {}
    for part in range(6):
        write("target", {})
        (copy_journals / str(part)).write_text("")
        result = json.loads(run(copy, "", 0, str(part), "6").stderr.splitlines()[-1])
        keys = target()
        assert result["remaining_from_inventory"] == 0 and result["created"] == len(keys)
        assert not copied.keys() & keys.keys()
        copied.update(keys)
    assert copied == partitioned
    write("source", source)
    write("target", base)

    baseline = env | {"MEDIA_DELTA_PHASE": "baseline"}
    write("source", base | {"pending-upload": obj("withdrawn")})
    assert run(copy | {"FIXTURE_PENDING_PUT": "pending-upload"}, "", 1).stdout == ""
    write("source", base)
    assert target() == base
    for phase, payload in ((baseline, ""), (env, data), (copy, "")):
        refused = run(phase, payload, 1)
        assert refused.stdout == "" and "A destination write is unresolved" in refused.stderr
        assert target() == base
    # This fixture knows the delayed write was cancelled without creating the object.
    records = (copy_journals / "0").read_text().splitlines(keepends=True)
    assert json.loads(records[-1]) == ["create", "pending-upload"]
    (copy_journals / "0").write_text("".join(records[:-1]))
    assert run(baseline, "", 0).stdout
    write("source", source)

    extra = source | {"already-deleted-at-source": obj("old object")}
    write("target", extra)
    refused = run(baseline, "", 1)
    assert refused.stdout == "" and "Destination-only keys: 1" in refused.stderr and target() == extra
    write("target", base)
    refused = run(baseline, "", 1)
    assert refused.stdout == "" and "content differs: 1" in refused.stderr and target() == base
    write("target", source)
    assert json.loads(run(baseline, "", 0).stdout)["source"] == versions(source)
    assert json.loads(run(baseline | {"FIXTURE_DESTINATION_THROTTLE": "1"}, "", 0).stdout)["source"] == versions(source)
    parity = json.loads(run(baseline | {"FIXTURE_MULTIPART_SOURCE": "1"}, "", 0).stderr.splitlines()[-1])
    assert parity["streaming_sha256_matches"] == len(source) and parity["metadata_matches"] == len(source)
    write("target", source | {"manifest": obj("B", CacheControl="private")})
    refused = run(baseline, "", 1)
    assert refused.stdout == "" and "metadata differs: 1" in refused.stderr
    write("target", source)
    refused = run(baseline | {"FIXTURE_BASELINE_DRIFT": "1"}, "", 1)
    assert refused.stdout == "" and "changed during the parity comparison" in refused.stderr and target() == source
    write("target", base)
    stale = "ab" * 32 + "\n" + json.dumps(snapshot | {"destination_endpoint": "https://superseded.example"})
    assert "different destination" in run(env, stale, 1).stderr
    old_snapshot = "ab" * 32 + "\n" + json.dumps(snapshot | {"source": versions(source), "destination": versions(extra)})
    assert "unresolved destination-only keys" in run(env, old_snapshot, 1).stderr
    assert target() == base

    metadata_only_change = base | {"manifest": obj("A", CacheControl="private", ContentDisposition="attachment")}
    assert versions(metadata_only_change) == versions(base)
    write("source", metadata_only_change)
    refused = run(env, data, 1)
    assert refused.stdout == "" and "Metadata differs on unchanged inventory entries: 1" in refused.stderr
    assert target() == base
    write("source", source)
    write("target", metadata_only_change)
    refused = run(env, data, 1)
    assert refused.stdout == "" and "unverified destination metadata" in refused.stderr
    assert target() == metadata_only_change

    matching_headers = {"CacheControl": "public, max-age=60", "ContentDisposition": "inline"}
    write("source", source | {"manifest": obj("B", **matching_headers)})
    write("target", base | {"manifest": obj("A", **matching_headers)})
    run(env, data, 0)
    assert target()["manifest"]["headers"] == matching_headers and target()["manifest"]["body"] == "B"
    write("source", source)
    write("target", base)

    for probe_env, status in ((env, 0), (env | {"FIXTURE_OPEN_GATE": "1"}, 1)):
        probe_result = subprocess.run(["php", "-r", source_probe], cwd=fixture, env=probe_env, text=True, capture_output=True)
        assert probe_result.returncode == status, probe_result.stderr
    run(env | {"FIXTURE_LOST_RESPONSE": "manifest"}, data, 1)
    intermediate = target()
    assert intermediate["manifest"]["body"] == "B"
    assert "sz-media-handover" in intermediate["manifest"]["metadata"]
    # The fixture knows the earlier write completed, even though its response was lost.
    with journal.open("a") as records:
        records.write(json.dumps(["done", "manifest"]) + "\n")
    write("source", source | {"manifest": obj("B", **matching_headers)})
    refused = run(env | {"FIXTURE_LOST_RESPONSE": "manifest"}, data, 1)
    assert refused.stdout == ""
    older = target()
    assert older["manifest"]["headers"] == matching_headers
    updated_headers = matching_headers | {"CacheControl": "public, max-age=120"}
    write("source", source | {"manifest": obj("B", **updated_headers)})
    refused = run(env, data, 1)
    assert refused.stdout == "" and "A destination write is unresolved" in refused.stderr
    assert target() == older
    with journal.open("a") as records:
        records.write(json.dumps(["done", "manifest"]) + "\n")
    run(env, data, 0)
    intermediate = target()
    assert intermediate["manifest"]["body"] == "B" and intermediate["manifest"]["headers"] == updated_headers
    intermediate["independent"] = obj("newer")
    del intermediate["deleted"]
    write("target", intermediate)
    source |= {"manifest": obj("C", CacheControl="public, max-age=120"), "independent": obj("B"),
               "deleted": obj("B"), "late-upload": obj("accepted")}
    write("source", source)

    seal = run(env, data, 0).stdout
    latest = target()
    assert latest["manifest"]["body"] == "C" and latest["manifest"]["metadata"]["owner"] == "fixture"
    assert latest["manifest"]["headers"] == {"CacheControl": "public, max-age=120"}
    assert latest["independent"]["body"] == "newer" and "deleted" not in latest
    assert latest["late-upload"]["body"] == "accepted"
    late_upload = latest.pop("late-upload")
    write("target", latest)
    refused = run(env, data, 1)
    assert refused.stdout == "" and "Previously attempted creates are now missing from the destination: 1" in refused.stderr
    assert target() == latest
    audit = env | {"FIXTURE_CURRENT_ENDPOINT": target_endpoint, "MEDIA_DELTA_PHASE": "final", "FIXTURE_RUNNING_RELEASE": release}
    assert json.loads(run(audit, seal, 0).stderr)["changed_since_fence"] == 0
    assert target() == latest
    gate_root = fixture / "media-writer-gates"
    source_gate = gate_root / "syrianzone-app-blue"
    target_gate = gate_root / "syrianzone-app-green"
    for gate in (source_gate, target_gate):
        gate.mkdir(parents=True)
        (gate / "writers.lock").touch()
        (gate / "closed").touch()
    sealed = fixture / ".media-cutover-170-dedicated.sealed"
    sealed.write_text(seal)
    attempt_id = "11111111-2222-3333-4444-555555555555"
    (source_gate / "transfer-started").write_text(attempt_id + "\n")
    audited = fixture / ".media-cutover-170-dedicated.audited"
    seal_sha = f"{hashlib.sha256(seal.encode()).hexdigest()}  .media-cutover-170-dedicated.sealed"
    audit_line = f"{attempt_id} {seal_sha}\n"

    wrong_lock = fixture / "wrong-lock"
    wrong_lock.mkdir()
    (wrong_lock / "closed").hardlink_to(target_gate / "closed")
    wrong_marker = fixture / "wrong-marker"
    wrong_marker.mkdir()
    (wrong_marker / "writers.lock").hardlink_to(target_gate / "writers.lock")
    (wrong_marker / "closed").touch()
    verifier_env = audit | {"FIXTURE_GATE_DIR": str(target_gate), "PATH": f"{commands}:{os.environ['PATH']}"}
    with (wrong_lock / "writers.lock").open("w") as unrelated_lock:
        fcntl.flock(unrelated_lock, fcntl.LOCK_EX)
        # Missing, mismatched-digest, or prior-attempt final source audit must block activation.
        audited.unlink(missing_ok=True)
        missing_audit = subprocess.run(
            [release_helper, "activate", source_gate, target_gate, sealed,
             verifier, fixture, source_gate.name, target_gate.name, release],
            env=verifier_env, text=True, capture_output=True,
        )
        assert missing_audit.returncode == 1 and "must pass the final audit" in missing_audit.stderr, missing_audit.stderr
        assert not (target_gate / "admitted").exists() and (target_gate / "closed").exists()

        audited.write_text(f"{attempt_id} {'0' * 64}  .media-cutover-170-dedicated.sealed\n")
        stale_audit = subprocess.run(
            [release_helper, "activate", source_gate, target_gate, sealed,
             verifier, fixture, source_gate.name, target_gate.name, release],
            env=verifier_env, text=True, capture_output=True,
        )
        assert stale_audit.returncode == 1 and "must pass the final audit" in stale_audit.stderr, stale_audit.stderr
        assert not (target_gate / "admitted").exists() and (target_gate / "closed").exists()

        audited.write_text(f"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee {seal_sha}\n")
        prior_attempt_audit = subprocess.run(
            [release_helper, "activate", source_gate, target_gate, sealed,
             verifier, fixture, source_gate.name, target_gate.name, release],
            env=verifier_env, text=True, capture_output=True,
        )
        assert prior_attempt_audit.returncode == 1 and "must pass the final audit" in prior_attempt_audit.stderr, prior_attempt_audit.stderr
        assert not (target_gate / "admitted").exists() and (target_gate / "closed").exists()

        audited.write_text(audit_line)
        for overrides, status, message in (
            ({"FIXTURE_GATE_DIR": str(fixture)}, 1, "cannot open its writer lock"),
            ({"FIXTURE_GATE_DIR": str(wrong_lock)}, 1, "unexpected writer lock or closed marker"),
            ({"FIXTURE_GATE_DIR": str(wrong_marker)}, 1, "unexpected writer lock or closed marker"),
            ({"FIXTURE_CURRENT_ENDPOINT": source_endpoint}, 1, "unexpected bucket or endpoint"),
            ({"FIXTURE_BACKUP_ENDPOINT": target_endpoint}, 1, "unexpected bucket or endpoint"),
            ({"FIXTURE_NO_LEGACY": "1"}, 1, "unexpected bucket or endpoint"),
            ({"FIXTURE_OPEN_GATE": "1"}, 1, "gate did not respond"),
            ({"FIXTURE_WRITE_DENIED": "1"}, 1, "Destination media write probe failed"),
            ({"FIXTURE_PART_FAILED": "1"}, 1, "Destination media write probe failed"),
            ({"FIXTURE_ABORT_FAILED": "1"}, 1, "Destination media write probe failed"),
            ({"FIXTURE_SOURCE_RUNNING": "true"}, 1, ""),
            ({"FIXTURE_RUNNING_RELEASE": "b" * 40}, 1, ""),
            ({"FIXTURE_MOUNTED_RELEASE": str(fixture / "releases" / ("b" * 40))}, 1, ""),
            ({"FIXTURE_RUNNING_RELEASE": "b" * 40, "FIXTURE_MOUNTED_RELEASE": str(fixture / "releases" / release)}, 0, ""),
            ({}, 0, ""),
        ):
            (target_gate / "admitted").unlink(missing_ok=True)
            (target_gate / "closed").touch()
            (fixture / "probe-aborted").unlink(missing_ok=True)
            verified = subprocess.run(
                [release_helper, "activate", source_gate, target_gate, sealed,
                 verifier, fixture, source_gate.name, target_gate.name, release],
                env=verifier_env | overrides, text=True, capture_output=True,
            )
            assert verified.returncode == status and message in verified.stderr, verified.stderr
            assert (target_gate / "admitted").exists() == (status == 0)
            assert (target_gate / "closed").exists() == (status == 1)
            assert (fixture / "probe-aborted").exists() == (status == 0 or "FIXTURE_PART_FAILED" in overrides)
    write("source", source | {"after-fence": obj("failed fence")})
    assert json.loads(run(audit, seal, 1).stderr)["changed_since_fence"] == 1
    assert target() == latest
    orphaned = latest | {"orphaned-delta": obj("partially copied and later deleted"), "late-upload": late_upload}
    write("target", orphaned)
    assert "New target-only keys: 1" in run(env, data, 1).stderr
    assert target() == orphaned

    # Approved cleanup of a replaced baseline object restores the exact prior version.
    write("source", source | {"manifest": obj("C")})
    write("target", intermediate | {"manifest": base["manifest"], "late-upload": late_upload})
    run(env, data, 0)
    assert target()["manifest"]["body"] == "C"
    assert target()["independent"]["body"] == "newer" and "deleted" not in target()

    write("source", base | {"manifest": obj("B", **matching_headers)})
    write("target", base | {"manifest": obj("A", **matching_headers)})
    journal.write_text("")
    refused = run(env | {"FIXTURE_STALE_METADATA": "manifest"}, data, 1)
    assert refused.stdout == "" and "Destination metadata changed after the conditional write" in refused.stderr
    assert json.loads(journal.read_text()) == ["replace", "manifest"]

print("Metadata conflicts, unresolved writes, missing prior creates, restored baseline retry, independent updates and deletions, source-only audit, and admission checks passed.")
