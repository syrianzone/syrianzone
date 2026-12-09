# Media writer handover for #170

The old writer stays active until the guard, deletion handling and cutover checks have passed review. The handover uses a short pause for new mutations. Accepted uploads finish before reconciliation. New requests during the pause get an uncacheable 503 with `Retry-After` and must retry. Ordinary reads and health checks still work.

## Who can write

HTTP uploads and changes run synchronously. The paths include avatars and account closure, the hosted asset library, places and photos, recipes and imports, Guess Who, Compass, promises, officials, Gov Apps, wildlife, and MCP tools that import images. The guard takes a shared lock before a mutation enters its handler and releases it after the handler returns. It also covers the Google callback.

Startup writes include the tierlist, GeoJSON and static media commands, along with seed commands. The scheduled account purge removes hosted avatars and draft recipe images. Guarded Artisan invocations wait for the gate to open and return 75 if the wait expires. Schedule the handover away from the daily purge and retry any guarded job that times out. The only application queue job at the reviewed revision posts tierlist updates to X. It does not write R2 media. Confirm there are no external or manual media writers before starting. The backup commands use their existing disk and run independently.

## Sequence

1. Prepare the releases and destination settings first. Deploy the guard on a release that still uses the source bucket. Use the optional Compose file alongside the base and generated fast-release override. Install an empty `writers.lock` file in each root-owned gate directory, with read access for the app. Keep the lock files on the same host and keep their inodes for the duration. Both colors must read their separate mounts. Verify `MEDIA_WRITER_GATE_DIRECTORY` is available to HTTP and Artisan. Install the handover script as `/opt/syrianzone/media-writer-handover.sh`.
2. Use the parity snapshot from when the inventories matched. Reconcile any source removals before replacing that snapshot. Confirm the managed copy job is idle and keep deployment and manual media jobs out of the handover window. Close the idle destination gate and verify it rejects writes. Run the pre-activation delta through the host script while the active release still points at the source. It allows up to 15 seconds for accepted source writes to drain and 40 seconds for the copy process inside the container. It holds both exclusive locks during reconciliation.
3. Use conditional copies. Read each changed source object by the ETag that was listed. Create a missing destination key with `If-None-Match: *`. Replace a stale copy only if its version still matches the parity snapshot and the conditional destination write succeeds. Preserve a replacement or deletion on the destination. If source keys disappeared after the snapshot, pause for the approved deletion handling.
4. After reconciliation, seal the source inventory and keep the old gate closed. Build, transfer and unpack the release before closing the gate. Use 60 seconds from the start of activation to establish that the new release is healthy, that Caddy sends traffic to it, and that the old container is stopped. Use `media-writer-release.sh activate` with that verification command to open the destination. It records admission before opening the gate. The post-switch job only audits source keys and versions against the sealed inventory and reports drift.
5. Verify the release SHA and health, both public origins, and a live upload using a unique destination key. Verify its bytes and response headers, then remove the probe. Check the static upload result and the existing private backup inventory.

If the drain times out, the source automatically reopens. If the copy fails, its connection is lost, or the activation deadline expires, keep both gates closed until you have checked which release is serving and confirmed that the copy and deploy processes stopped. Before destination admission, stop the destination release if it started and restore routing to the source if needed. Use `media-writer-release.sh restore` with those checks. It archives the seal and opens the source. After destination admission, the helper blocks source reopen even if the destination gate has since closed. Recover on the destination bucket until a separately approved reverse reconciliation has handled destination updates and deletions.

## Local checks

- `vendor/bin/pest tests/Feature/MediaWriterGateTest.php` exercises the normal avatar upload route and the health endpoint.
- `bash tests/Operations/media-writer-handover.sh` exercises concurrent writers, the accepted-upload drain, and both timeout paths.
- `bash tests/Operations/media-writer-layout.sh` runs two isolated Docker fixtures using loopback, plus the release and rollback helpers.
