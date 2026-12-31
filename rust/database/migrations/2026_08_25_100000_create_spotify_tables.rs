use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("songs", |table| {
      table.id();
      table.string("title");
      table.string("artist").nullable();
      table.string("slug").unique();
      // processing|ready|failed
      table.string("status").default("processing").index();
      table.integer("duration_seconds").unsigned().nullable();
      // R2 key: spotify/songs/{id}/{uuid}.mp3
      table.string("audio_path").nullable();
      // R2 key: spotify/covers/{id}/{uuid}.webp
      table.string("cover_path").nullable();
      table.long_text("lyrics_lrc").nullable();
      // none|pending|ready|failed
      table.string("lyrics_status").default("none");
      table.text("error").nullable();
      // internal, never serialized: the original upload stays on the local disk
      // for failed songs so the admin retry endpoint can reprocess it
      table.string("temp_path").nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("playlists", |table| {
      table.id();
      table.string("name");
      table.string("slug").unique();
      table.string("edit_token").length(64);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("playlist_song", |table| {
      table.id();
      table.foreign_id("playlist_id").references("playlists").cascade_on_delete();
      table.foreign_id("song_id").references("songs").cascade_on_delete();
      table.integer("position").unsigned();
      table.unique(["playlist_id", "song_id"]);
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_08_25_100000_create_spotify_tables.php (51 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; constrained() written out as references("playlists") and references("songs").
//   review:     0 fixed, 0 rejected
