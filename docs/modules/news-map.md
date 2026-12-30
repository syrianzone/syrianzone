# News map

`/news-map` shows what official channels announced that changes a place in Syria: what began, opened, stopped or is needed, where, and what happened next. Every story links to the official post; nothing is written by us.

## Where things are

| Part | Place |
|---|---|
| Page | `resources/js/Pages/NewsMap`, rules it shares in `resources/js/Domain/newsMap` |
| Public answer | `GET /api/v1/news-stories` (`NewsStoriesApiController`, `App\Services\NewsMap\NewsStories`) |
| Stories | table `news_stories`; the first ones come from `resources/data/news-stories.json` (`datasets:seed-once`) |
| Channels | `resources/data/news-map.json` `channels`; how far each was read: table `news_channels` |
| Reader | `php artisan news-map:sync`, every five minutes in production (`routes/console.php`); one run takes about two minutes |
| Second source | Jard's feed (`JardFeed`, `JardSync`), only with `JARD_KEY` |
| Admin page | `/admin/news-map` (superadmins): find a story by its words or its link, hide it or show it again, see which channels were not read |

## How a post becomes a story

1. `ChannelPage` opens the channel's public web page (`t.me/s/<channel>?after=<post>`) and goes forward from the last post it read. A page without posts that does not say so is an error, never a quiet day.
2. `PostReader` gives the post to the reader that knows the channel (`Reading/`): SANA, a governorate, a ministry, lost services (electricity, water, phones), announcements for students and Syrians abroad (from a ministry's own channel only a date for students that it sets or moves). They are rules, not a model that writes: what they are not sure of is left out.
3. For governorates and ministries a second opinion must agree (`SecondOpinion`): a small table of word weights learned from 60,000 posts, `resources/data/news-map-second-opinion.gz`.
4. `Telling/StoryBook` takes it into the stories: posts about one thing are one story with steps (`Joiner`, `NoticeJoiner`), the same news from two channels is told once (`Twins`), `Mender` corrects or leaves out what the headline itself contradicts, `Chain` links it to what came before.

A story changes only when a new post joins it. A story an editor hid stays hidden, also when a new post joins it.

## Jard, the second opinion

[Jard](https://jard.chat) collects the posts of the official channels and gives each a plain headline, the places it names and a subject. Its feed fills in what our reader is not sure of; it never decides what the map says.

- Without `JARD_KEY` nothing is asked and the page works from the channels alone.
- `JardSync` asks what is new every 15 minutes, by Jard's own numbers (`after_id`), and keeps the last one in the `news_channels` row `jard`. Jard takes posts in by batches, so its part of the news comes hours later; the channels stay the live source. Its times can be hours off and are not used.
- `HintedReader` reads a post again with the hint. The post is taken when our rules find the news under the plain headline, or when our two readers disagreed and Jard files it under works. A stop, a warning, a move or a need must stand in the channel's own words. So must a number, and that something is open: Jard may add up two towns, or write «reached» for a survey. What the post does not say is left away, or counts as only begun.
- The post is then opened on the official channel. The words, the time and the link on the map are always the channel's; a post that was taken down there is not told. A line that judges a government is not shown.
- SANA and state television are read directly only.

When Jard does not answer, or its daily limit is used up, its place is kept and the next run asks again. The time «last updated» on the page counts the channels, not Jard.

## Rules that must stay

- Violence and grief are never drawn, and the days in `silent_days` of `news-map.json` stay empty: news of a market beside a massacre would be a lie by silence.
- The three totals on the page are counted from stories a person checked (`total`). The reader never sets one.
- A story shows the channel's own words, shortened, never put another way.

## Changing a rule

The word lists are in `resources/data/news-map-words.json`, by name; the logic is in `Reading/` and `Telling/`. Words are written in plain letters: ا also reads أ إ آ, ه also ة. The list `everyday` holds village names that are also ordinary words (السياحه, المعامل): they count only straight after «بلدة», «قرية» and the like. A town the atlas lists under two names («مسكنة / عنيزة») is found by either.

`tests/Fixtures/news-map-readings.json` holds real posts and what the reader says about each. After a change run `php artisan test tests/Feature/NewsMap`: a failing line is a post that now reads differently. Check that it reads better, then correct the line.

## When a channel stops

`news-map:sync` names it, and `news_channels.error` keeps the reason. The others go on, and the channel is read from where it stopped when it answers again. One post that cannot be read is reported and passed over; three of them mean that the reader or the page changed, and the channel keeps its place until that is fixed. Before the bundled stories are loaded (`datasets:seed-once news`) nothing is read. To read one by hand: `php artisan news-map:sync --channel=sana_gov`.
