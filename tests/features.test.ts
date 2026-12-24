import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMovieNightComponents, buildMovieNightEmbed } from '../src/embeds/movie-night.ts';
import { buildFaqCard, buildUpdatesCard, buildCommandsCard, type CardContext } from '../src/embeds/cards.ts';
import { hashSlashCommandBody } from '../src/discord/slash-body-hash.ts';
import { buildQueueEmbed, hashQueueEmbedPayload } from '../src/embeds/queue.ts';
import { buildWeeklyDigestEmbed } from '../src/embeds/weekly-digest.ts';
import { deriveAchievements } from '../src/utils/achievements.ts';
import { readResponseBytesLimited } from '../src/utils/http-body.ts';
import { planWelcomeEmbedSync } from '../src/utils/setup-plan.ts';
import { localScheduleParts, nextReminderRetryAt, parseFutureTime, weeklyPeriodKey } from '../src/utils/schedule.ts';

test('weekly schedule respects the configured IANA timezone', () => {
  const parts = localScheduleParts(new Date('2026-07-05T08:30:00.000Z'), 'Europe/Berlin');
  assert.deepEqual(parts, { dateKey: '2026-07-05', day: 0, hour: 10 });
});

test('weekly schedule catches up after the configured day without double periods', () => {
  assert.equal(weeklyPeriodKey(new Date('2026-07-05T07:00:00Z'), 'Europe/Berlin', 0, 10), null);
  assert.equal(weeklyPeriodKey(new Date('2026-07-05T08:00:00Z'), 'Europe/Berlin', 0, 10), '2026-07-05');
  assert.equal(weeklyPeriodKey(new Date('2026-07-06T08:00:00Z'), 'Europe/Berlin', 0, 10), '2026-07-05');
});

test('future time parser accepts relative values and rejects the past', () => {
  const now = Date.parse('2026-07-01T10:00:00.000Z');
  assert.equal(parseFutureTime('2h', now)?.toISOString(), '2026-07-01T12:00:00.000Z');
  assert.equal(parseFutureTime('1d', now)?.toISOString(), '2026-07-02T10:00:00.000Z');
  assert.equal(parseFutureTime('2026-06-01T10:00:00.000Z', now), null);
  assert.equal(parseFutureTime('not-a-date', now), null);
});

test('reminder retries back off and stop after five failures', () => {
  const now = new Date('2026-07-02T10:00:00Z');
  assert.equal(nextReminderRetryAt(0, now)?.toISOString(), '2026-07-02T10:05:00.000Z');
  assert.equal(nextReminderRetryAt(3, now)?.toISOString(), '2026-07-02T10:40:00.000Z');
  assert.equal(nextReminderRetryAt(4, now), null);
});

test('limited response reader enforces declared and streamed sizes', async () => {
  const accepted = await readResponseBytesLimited(new Response('abcd'), 4);
  assert.equal(new TextDecoder().decode(accepted), 'abcd');
  await assert.rejects(() => readResponseBytesLimited(new Response('abcde'), 4), /exceeds/);
  await assert.rejects(
    () => readResponseBytesLimited(new Response('a', { headers: { 'content-length': '5' } }), 4),
    /exceeds/,
  );
});

test('achievement thresholds unlock deterministic badges', () => {
  const badges = deriveAchievements({
    level: 10,
    messages: 1_000,
    rep: 25,
    suggestions: 10,
    movieVotes: 1,
    giveawayWins: 1,
    hasBirthday: true,
  });
  assert.equal(badges.some((badge) => badge.name === 'Chatmaschine'), true);
  assert.equal(badges.some((badge) => badge.name === 'Community-Stütze'), true);
  assert.equal(badges.some((badge) => badge.name === 'Glückspilz'), true);
  assert.equal(badges.length, 12);
});

test('weekly digest stays inside Discord embed limits', () => {
  const embed = buildWeeklyDigestEmbed({
    periodLabel: '28.06.2026 – 05.07.2026',
    newOnPlex: 12,
    imports: 18,
    requestsCreated: 5,
    requestsAvailable: 4,
    requestsDeclined: 1,
    requestsFailed: 0,
    suggestions: 3,
    starboardPosts: 2,
    topUser: { name: 'A'.repeat(200), xp: 12_345, level: 11 },
    sourceCounts: Array.from({ length: 40 }, (_, index) => ({ source: `source-${index}`, count: index })),
  }).toJSON();
  assert.equal((embed.title?.length ?? 0) <= 256, true);
  assert.equal(embed.fields?.every((field) => field.value.length <= 1_024), true);
});

test('movie night renders nominations and only exposes voting while open', () => {
  const night = {
    id: 1,
    guildId: '123',
    channelId: '456',
    messageId: '789',
    title: 'Sommerabend',
    scheduledAt: new Date('2026-07-05T18:00:00.000Z'),
    status: 'open' as const,
    createdBy: '123',
    createdAt: new Date('2026-07-01T10:00:00.000Z'),
    closedAt: null,
  };
  const nominations = [{
    id: 4,
    movieNightId: 1,
    title: 'Dune',
    url: 'https://example.test/dune',
    nominatedBy: '123',
    createdAt: new Date('2026-07-01T11:00:00.000Z'),
  }];
  const view = { night, nominations, voteCounts: new Map([[4, 3]]) };
  const embed = buildMovieNightEmbed(view).toJSON();
  assert.match(embed.description ?? '', /Dune/);
  assert.equal(buildMovieNightComponents(view).length, 1);
  assert.equal(buildMovieNightComponents({ ...view, night: { ...night, status: 'closed' } }).length, 0);
});

test('slash command body hash is stable for the same payload', () => {
  const body = [{ name: 'ping', type: 1 }, { name: 'help', type: 1 }];
  assert.equal(hashSlashCommandBody(body), hashSlashCommandBody(body));
  assert.notEqual(hashSlashCommandBody(body), hashSlashCommandBody([{ name: 'ping', type: 1 }]));
});

test('live queue payload hash ignores embed timestamp', () => {
  const empty = { sonarr: null, radarr: null, sab: null };
  const first = buildQueueEmbed(empty)
    .setTitle('📡 Live-Downloads')
    .setFooter({ text: 'MagguuBot · aktualisiert jede Minute' });
  const second = buildQueueEmbed(empty)
    .setTitle('📡 Live-Downloads')
    .setFooter({ text: 'MagguuBot · aktualisiert jede Minute' });
  assert.equal(hashQueueEmbedPayload(first), hashQueueEmbedPayload(second));
  const changed = buildQueueEmbed({
    sonarr: {
      page: 1,
      pageSize: 1,
      sortKey: 'timeleft',
      sortDirection: 'ascending',
      totalRecords: 1,
      records: [{
        id: 1,
        title: 'Show',
        size: 100,
        sizeleft: 50,
        status: 'downloading',
        trackedDownloadState: 'downloading',
      }],
    },
    radarr: null,
    sab: null,
  })
    .setTitle('📡 Live-Downloads')
    .setFooter({ text: 'MagguuBot · aktualisiert jede Minute' });
  assert.notEqual(hashQueueEmbedPayload(first), hashQueueEmbedPayload(changed));
});

test('live queue clamps invalid progress and field sizes', () => {
  const embed = buildQueueEmbed({
    sonarr: {
      page: 1,
      pageSize: 1,
      sortKey: 'timeleft',
      sortDirection: 'ascending',
      totalRecords: 1,
      records: [{
        id: 1,
        title: 'X'.repeat(2_000),
        size: 100,
        sizeleft: -500,
        status: 'downloading',
        trackedDownloadState: 'downloading',
      }],
    },
    radarr: null,
    sab: null,
  }).toJSON();
  assert.equal(embed.fields?.every((field) => field.value.length <= 1_024), true);
  assert.match(embed.fields?.[0]?.value ?? '', /██████████████/);
});

test('pinned FAQ and updates cards keep the current addon install facts', () => {
  const ctx: CardContext = { channels: {}, commands: new Map([['help', { subcommands: new Set<string>() }]]) };
  const faq = buildFaqCard(ctx).embeds[0]!.toJSON();
  const faqText = [faq.description, ...(faq.fields ?? []).map((field) => field.value)].join('\n');
  assert.match(faqText, /EllesmereUI/);
  assert.match(faqText, /9\.0\.6\+/);
  assert.match(faqText, /MagguuUI/);
  assert.match(faqText, /Magguu Settings/);
  assert.match(faqText, /MagguuUI_Data/);
  assert.match(faqText, /MagguuUI_EUI/);
  assert.match(faqText, /MagguuUI_Media/);
  assert.match(faqText, /\[Data\]/);
  assert.match(faqText, /\[EUI\]/);
  assert.match(faqText, /\[Media\]/);
  assert.match(faqText, /alle vier aktiviert/);
  assert.match(faqText, /Profile laden/);
  assert.match(faqText, /EXBoss, EXCore/);
  assert.match(faqText, /EllesmereUI, MagguuUI, BigWigs, LittleWigs, Northern Sky, EXBoss, EXCore/);
  assert.match(faqText, /BugGrabber, BugSack, HandyNotes, HandyNotes MapNotes, MDT, Raider\.IO, Simulationcraft, Talent Tree Tweaks, Whisper Messenger, Waypoint UI, GTFO, Auctionator, Smart Reminders/);
  assert.match(faqText, /Forever \(5\):\*\* EllesmereUI, MagguuUI, BigWigs, BigWigs Forever, LittleWigs\n/);
  assert.equal(/Northern Sky Raid Tools/.test(faqText), false);
  assert.match(faqText, /Forever \(\+10\):\*\* Auctionator, Whisper Messenger, Waypoint UI, Talent Tree Tweaks, GTFO, BugSack, BugGrabber, Polestar Guides, OneForAll - Forever, Layer-Swap/);
  assert.equal(/Ellesmere WIM Skin/.test(faqText), false);
  assert.equal(/KeystoneLoot/.test(faqText), false);
  assert.match(faqText, /Ellesmere-Startpopup/);
  assert.match(faqText, /Window & Tooltip Skins/);
  assert.match(faqText, /Edit Mode/);
  assert.match(faqText, /BigWigs, LittleWigs, Northern Sky/);
  assert.equal(/Premade Groups Filter/.test(faqText), false);
  assert.match(faqText, /11 Client-Sprachen/);
  assert.equal(/Archon-BiS/.test(faqText), false);
  assert.match(faqText, /Optionen/);
  assert.match(faqText, /Changelog/);
  assert.match(faqText, /Ready for WoW-Patch \*\*12\.1\.7\*\*/);
  assert.match(faqText, /v12\.1\.10/);
  assert.match(faqText, /WoW Forever/);
  assert.match(faqText, /Midnight \*\*12\.0\*\*/);
  assert.match(faqText, /\/mui tools/);
  assert.match(faqText, /Magguu-Profile übernehmen/);
  assert.match(faqText, /Smart Tab/);
  assert.match(faqText, /Quick Focus/);
  assert.match(faqText, /Lautsprecher/);
  assert.match(faqText, /NAMEN & FARBEN/);
  assert.equal(/EXBoss-Split/.test(faqText), false);
  assert.equal(/Hide Services/.test(faqText), false);
  assert.match(faqText, /Profile laden nur aktivieren/);
  assert.match(faqText, /Itemlevel \(2P\/4P\)/);
  assert.match(faqText, /Auctionator\+Smart Reminders\+MapNotes/);
  assert.equal(/PGF\+/.test(faqText), false);
  assert.match(faqText, /Forever: getrennte Profile/);
  assert.equal(/Forever: Setup wie Retail/.test(faqText), false);
  assert.match(faqText, /Retail: Waypoint\/HandyNotes\/TTT\/GTFO\/BugSack/);
  assert.match(faqText, /Forever ohne HandyNotes-Import seit 30\.11\./);
  assert.match(faqText, /Banner \*\*5×\*\*/);
  assert.match(faqText, /Keybinds, Boost, BigWigs-Leistenstil/);
  assert.match(faqText, /BigWigs-Leistenstil/);
  assert.match(faqText, /klassenfarbige Keybinds/);
  assert.match(faqText, /MapNotes mit HandyNotes/);
  assert.equal(/Zygor/.test(faqText), false);
  assert.equal(/\bRXP\b/.test(faqText), false);
  assert.match(faqText, /Import-Buttons \(10, sobald installiert\): BigWigs, Northern Sky, EXBoss, Smart Reminders, Whisper Messenger, Waypoint UI, HandyNotes, Talent Tree Tweaks, GTFO, BugSack\. LittleWigs nutzt die BigWigs-Einstellungen/);
  assert.match(faqText, /Retail: 10 Setup-Buttons/);
  assert.equal(/Setup-Buttons BigWigs\/NSRT\/EXBoss\/Smart Reminders\/Whisper Messenger\./.test(faqText), false);
  assert.equal(/Install All/.test(faqText), false);
  assert.equal(/\bBake\b/.test(faqText), false);
  assert.match(faqText, /Profile\+Settings\+Begleiter/);
  assert.match(faqText, /nur Overlay\/QoL/);
  assert.match(faqText, /kein Neuimport/);
  assert.match(faqText, /Targeted Spell Bars/);
  assert.match(faqText, /MythicCast OFF/);
  assert.match(faqText, /Boiling Point/);
  assert.match(faqText, /AuraBuff CENTER/);
  assert.match(faqText, /Kein TopBar\/Hearth\/Magguu-FPS/);
  assert.equal(/Feintuning unter/.test(faqText), false);
  assert.equal(/Ashvane/i.test(faqText), false);
  assert.equal(/einen MagguuUI-Ordner/.test(faqText), false);
  assert.equal(/7\.9\.5/.test(faqText), false);
  assert.equal(/MagguuKSL/.test(faqText), false);
  assert.equal(/ElvUI Pflicht/.test(faqText), false);
  assert.equal(/Authors/.test(faqText), false);
  assert.equal(/Naowh/i.test(faqText), false);
  assert.equal(faq.fields?.every((field) => field.value.length <= 1_024), true);

  const updates = buildUpdatesCard(ctx).embeds[0]!.toJSON();
  assert.match(`${updates.description ?? ''}`, /vier.*Ordner/);
  assert.match(`${updates.description ?? ''}`, /MagguuUI_Data/);
  assert.match(`${updates.description ?? ''}`, /Magguu Settings/);
  assert.match(`${updates.description ?? ''}`, /Profile laden/);
  assert.match(`${updates.description ?? ''}`, /aktiviert nur/);
  assert.equal(/Install All/.test(`${updates.description ?? ''}`), false);
  assert.match(`${updates.description ?? ''}`, /nur Overlay\/QoL/);
  assert.match(`${updates.description ?? ''}`, /kein Neuimport/);
  assert.equal(/einen \*\*`MagguuUI`\*\*-Ordner/.test(`${updates.description ?? ''}`), false);
  assert.equal(/Naowh/i.test(`${updates.description ?? ''}`), false);

  const commands = buildCommandsCard(ctx).embeds[0]!.toJSON();
  assert.match(commands.description ?? '', /\/help/);
  assert.equal(/\/queue/.test(commands.description ?? ''), false, 'unregistered commands are not listed');
});

test('pinned FAQ card shows a supplied addon version instead of the fallback', () => {
  const ctx: CardContext = {
    channels: {},
    commands: new Map([['help', { subcommands: new Set<string>() }]]),
    addonVersion: 'v12.1.42',
  };
  const faq = buildFaqCard(ctx).embeds[0]!.toJSON();
  const faqText = [faq.description, ...(faq.fields ?? []).map((field) => field.value)].join('\n');
  assert.match(faqText, /\*\*v12\.1\.42\*\*/);
  assert.equal(/v12\.1\.9/.test(faqText), false);
  assert.match(faqText, /Ready for WoW-Patch \*\*12\.1\.7\*\*/);
});

test('setup dry-run plans welcome embed rewrites in full mode and skips them in fast mode', () => {
  const channels = [
    { planName: '❓・faq', status: 'exists' as const },
    { planName: '🎬・aktivität', status: 'exists' as const },
    { planName: '📊・wochenrückblick', status: 'exists' as const },
  ];
  const tracked = new Set(channels.map((channel) => channel.planName));
  const names = new Set(channels.map((channel) => channel.planName));

  const full = planWelcomeEmbedSync({
    fullSync: true,
    rolesChanged: false,
    refsChanged: false,
    welcomePlanNames: names,
    channels,
    trackedPlanNames: tracked,
  });
  assert.deepEqual(full.edit, ['❓・faq', '🎬・aktivität', '📊・wochenrückblick']);
  assert.deepEqual(full.post, []);

  const fast = planWelcomeEmbedSync({
    fullSync: false,
    rolesChanged: false,
    refsChanged: false,
    welcomePlanNames: names,
    channels,
    trackedPlanNames: tracked,
  });
  assert.deepEqual(fast.skip, ['❓・faq', '🎬・aktivität', '📊・wochenrückblick']);
  assert.deepEqual(fast.edit, []);

  const missingPin = planWelcomeEmbedSync({
    fullSync: false,
    rolesChanged: false,
    refsChanged: false,
    welcomePlanNames: names,
    channels,
    trackedPlanNames: new Set(['❓・faq']),
  });
  assert.deepEqual(missingPin.post, ['🎬・aktivität', '📊・wochenrückblick']);
});
