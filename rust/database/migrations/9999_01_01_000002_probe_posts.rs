use laravel::db::{AnyTransaction, Driver};

/// One table with the column types that the PHP migrations use most.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("probe_posts", |table| {
      // $table->id()
      table.id();
      // $table->foreignId('author_id')->constrained('probe_authors')->cascadeOnDelete()
      table.foreign_id("author_id").references("probe_authors").cascade_on_delete();
      // $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete()
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      // $table->string('title', 200)
      table.string("title").length(200);
      // $table->string('slug')->unique()
      table.string("slug").unique();
      // $table->text('body')->nullable()
      table.text("body").nullable();
      // $table->integer('votes')->default(0)
      table.integer("votes").default(0);
      // $table->smallInteger('rating')->nullable()
      table.small_integer("rating").nullable();
      // $table->unsignedBigInteger('views')->default(0)
      table.big_integer("views").unsigned().default(0);
      // $table->decimal('price', 18, 2)->nullable()
      table.decimal("price", 18, 2).nullable();
      // $table->boolean('is_featured')->default(false)
      table.boolean("is_featured").default(false);
      // $table->json('meta')->nullable()
      table.json("meta").nullable();
      table.json("extra").nullable();
      table.json("labels").nullable();
      // $table->enum('status', [...])->default('draft')
      table.enumeration("status", ["draft", "published", "archived"]).default("draft");
      // $table->date('published_on')->nullable()
      table.date("published_on").nullable();
      // $table->dateTime('starts_at')->nullable()
      table.date_time("starts_at").nullable();
      // $table->timestamp('reviewed_at')->nullable()
      table.timestamp("reviewed_at").nullable();
      table.string("internal_note").nullable();
      // $table->timestamps() and $table->softDeletes()
      table.timestamps();
      table.soft_deletes();

      // $table->unique(['author_id', 'title']) and $table->index(['status', 'published_on'])
      table.unique(["author_id", "title"]);
      table.index(["status", "published_on"]);
    })
    .await?;

  // A statement that only MySQL and MariaDB understand. SQLite, which runs the tests, skips it.
  if matches!(tx.driver(), Driver::MySql | Driver::MariaDb) {
    tx.query("ALTER TABLE probe_posts ADD FULLTEXT probe_posts_title_fulltext (title)")
      .statement()
      .await?;
  }

  Ok(())
}
