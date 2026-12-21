import { EmbedBuilder, type TextChannel } from 'discord.js';
import { and, eq, lte } from 'drizzle-orm';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { reminders, scheduledAnnouncements } from '../db/schema.js';
import { Colors, truncate } from '../embeds/colors.js';
import { logger } from '../utils/logger.js';
import { nextRecurringFireAt, nextReminderRetryAt } from '../utils/schedule.js';
import { createTickRunner } from '../utils/tick-runner.js';
import { tickBirthdays } from './birthday.js';
import { recoverAntiRaidProtection } from './anti-raid.js';
import { runAddonReleasePollTick } from './addon-release-poller.js';
import { runBlueTrackerTick } from './blue-tracker.js';
import { refreshWebsiteFaqCache } from './faq-autoanswer.js';
import { updateChannelTopics } from './channel-topics.js';
import { tickCountdowns } from './countdown-ticker.js';
import { getClient } from './client-ref.js';
import { tickGiveaways } from './giveaway.js';
import { runRssFeedTick } from './rss-manager.js';
import { tickTicketAutoClose } from './ticket-autoclose.js';
import { runWeeklyDigestTick } from './weekly-digest.js';
import { tickMovieNights } from './movie-night.js';
import { runDownloadLiveTick } from './download-live.js';
import { runAutomaticBackupTick } from './automatic-backup.js';
import { runPlexActivityCleanupTick } from './plex-activity-cleanup.js';
import { runPlexPauseFlushTick } from './plex-activity-pause.js';
import { runPlexCardTick } from './plex-card.js';
import { runRaidReminderTick } from './raid-reminders.js';
import { runFaqTopTick } from './faq-top.js';
import { runUnseenReportTick } from '../services/unseen-report.js';
import { runServerHealthTick } from './server-health.js';
import { runWelcomeCounterTick } from './welcome-counter.js';
import { runPlexNewDigestTick } from './plex-new-digest.js';
import { plexWeeklyNextRun, runPlexWeeklyTick } from './plex-weekly.js';
import { runPlexStaleSessionTick } from './plex-stale-sessions.js';
import { runDailySelfCheckTick } from './self-check.js';
import { runWebhookRetryTick } from '../server/webhook-retry.js';

const REMINDER_TICK_MS = 30_000;
const RAID_REMINDER_TICK_MS = 30_000;
const ANNOUNCE_TICK_MS = 30_000;
const BLUE_TRACKER_TICK_MS = 15 * 60_000;
const WEBSITE_FAQ_TICK_MS = 60 * 60_000;
// Checks often; channel-topics.ts itself limits PATCHes per channel (Discord: 2 topic edits / 10 min).
const TOPICS_TICK_MS = 2 * 60_000;
const COUNTDOWN_TICK_MS = 60_000;
const RSS_TICK_MS = 15 * 60_000;
const GIVEAWAY_TICK_MS = 30_000;
const BIRTHDAY_TICK_MS = 15 * 60_000;
const TICKET_AUTOCLOSE_TICK_MS = 30 * 60_000;
const WEEKLY_DIGEST_TICK_MS = 60 * 60_000;
const MOVIE_NIGHT_TICK_MS = 60_000;
const DOWNLOAD_LIVE_TICK_MS = 60_000;
const AUTOMATIC_BACKUP_TICK_MS = 60 * 60_000;
const WEBHOOK_RETRY_TICK_MS = 60_000;
const PLEX_ACTIVITY_CLEANUP_TICK_MS = 60 * 60_000;
const PLEX_PAUSE_FLUSH_TICK_MS = 30_000;
const PLEX_CARD_TICK_MS = 30_000;
const PLEX_WEEKLY_TICK_MS = 30 * 60_000;
/** Well below the 15 minute catch-up window of the new-added digest, so a transient failure is retried. */
const PLEX_NEW_DIGEST_TICK_MS = 5 * 60_000;
const FAQ_TOP_TICK_MS = 4 * 60_000;
const SERVER_HEALTH_TICK_MS = 15 * 60_000;
const WELCOME_COUNTER_TICK_MS = 15 * 60_000;
const UNSEEN_REPORT_TICK_MS = 60 * 60_000;
const PLEX_STALE_SESSION_TICK_MS = 60_000;
const SELF_CHECK_TICK_MS = 60 * 60_000;

interface ScheduledTick {
  /** Overlap key: the same tick never runs twice at once. */
  key: string;
  run: () => Promise<void>;
  /** Interval and its failure log; absent = boot only. */
  everyMs?: number;
  failed?: string;
  /** Failure log of the run right after startup; absent = no boot run. */
  bootFailed?: string;
  enabled?: () => boolean;
}

const isAddonReleasePollEnabled = (): boolean => Boolean(config.MAGGUUUI_READ_TOKEN) && config.ADDON_RELEASE_POLL_MINUTES > 0;

/** Every scheduled tick, in boot order. A new feed needs one line here (and its interval above). */
const TICKS: readonly ScheduledTick[] = [
  { key: 'reminders', everyMs: REMINDER_TICK_MS, run: processDueReminders, failed: 'reminder tick failed', bootFailed: 'reminder boot tick failed' },
  { key: 'raid-reminders', everyMs: RAID_REMINDER_TICK_MS, run: runRaidReminderTick, failed: 'raid reminder tick failed', bootFailed: 'raid reminder boot tick failed' },
  { key: 'announcements', everyMs: ANNOUNCE_TICK_MS, run: processDueAnnouncements, failed: 'announce tick failed', bootFailed: 'announce boot tick failed' },
  { key: 'topics', everyMs: TOPICS_TICK_MS, run: updateChannelTopics, failed: 'topics tick failed', bootFailed: 'topics boot tick failed' },
  { key: 'countdowns', everyMs: COUNTDOWN_TICK_MS, run: tickCountdowns, failed: 'countdown tick failed', bootFailed: 'countdown boot tick failed' },
  { key: 'rss', everyMs: RSS_TICK_MS, run: runRssFeedTick, failed: 'rss feed tick failed', bootFailed: 'rss boot tick failed' },
  { key: 'giveaways', everyMs: GIVEAWAY_TICK_MS, run: tickGiveaways, failed: 'giveaway tick failed', bootFailed: 'giveaway boot tick failed' },
  { key: 'birthdays', everyMs: BIRTHDAY_TICK_MS, run: tickBirthdays, failed: 'birthday tick failed', bootFailed: 'birthday boot tick failed' },
  { key: 'anti-raid-recovery', run: recoverAntiRaidProtection, bootFailed: 'anti-raid recovery failed' },
  { key: 'weekly-digest', everyMs: WEEKLY_DIGEST_TICK_MS, run: runWeeklyDigestTick, failed: 'weekly digest tick failed', bootFailed: 'weekly digest boot tick failed' },
  { key: 'movie-night', everyMs: MOVIE_NIGHT_TICK_MS, run: tickMovieNights, failed: 'movie night tick failed', bootFailed: 'movie night boot tick failed' },
  { key: 'download-live', everyMs: DOWNLOAD_LIVE_TICK_MS, run: runDownloadLiveTick, failed: 'download live tick failed', bootFailed: 'download live boot tick failed' },
  { key: 'automatic-backup', everyMs: AUTOMATIC_BACKUP_TICK_MS, run: runAutomaticBackupTick, failed: 'automatic backup tick failed', bootFailed: 'automatic backup boot tick failed' },
  { key: 'webhook-retry', everyMs: WEBHOOK_RETRY_TICK_MS, run: runWebhookRetryTick, failed: 'webhook retry tick failed', bootFailed: 'webhook retry boot tick failed' },
  { key: 'plex-activity-cleanup', everyMs: PLEX_ACTIVITY_CLEANUP_TICK_MS, run: runPlexActivityCleanupTick, failed: 'Plex activity cleanup tick failed', bootFailed: 'Plex activity cleanup boot tick failed' },
  { key: 'plex-pause-flush', everyMs: PLEX_PAUSE_FLUSH_TICK_MS, run: runPlexPauseFlushTick, failed: 'Plex pause flush tick failed', bootFailed: 'Plex pause flush boot tick failed' },
  { key: 'plex-card', everyMs: PLEX_CARD_TICK_MS, run: runPlexCardTick, failed: 'Plex card tick failed', bootFailed: 'Plex card boot tick failed' },
  { key: 'plex-stale-sessions', everyMs: PLEX_STALE_SESSION_TICK_MS, run: runPlexStaleSessionTick, failed: 'Plex stale session tick failed', bootFailed: 'Plex stale session boot tick failed' },
  { key: 'plex-weekly', everyMs: PLEX_WEEKLY_TICK_MS, run: () => runPlexWeeklyTick(), failed: 'Plex weekly card tick failed', bootFailed: 'Plex weekly card boot tick failed' },
  { key: 'plex-new-digest', everyMs: PLEX_NEW_DIGEST_TICK_MS, run: runPlexNewDigestTick, failed: 'Plex new-added digest tick failed', bootFailed: 'Plex new-added digest boot tick failed' },
  { key: 'faq-top', everyMs: FAQ_TOP_TICK_MS, run: runFaqTopTick, failed: 'FAQ top tick failed', bootFailed: 'FAQ top boot tick failed' },
  { key: 'unseen-report', everyMs: UNSEEN_REPORT_TICK_MS, run: async () => { await runUnseenReportTick(); }, failed: 'unseen media report tick failed', bootFailed: 'unseen media report boot tick failed' },
  { key: 'blue-tracker', everyMs: BLUE_TRACKER_TICK_MS, run: runBlueTrackerTick, failed: 'blue-tracker tick failed', bootFailed: 'blue-tracker boot tick failed', enabled: () => Boolean(config.WOW_BLUE_TRACKER_URL) },
  { key: 'addon-release', everyMs: config.ADDON_RELEASE_POLL_MINUTES * 60_000, run: runAddonReleasePollTick, failed: 'addon release poll tick failed', bootFailed: 'addon release poll boot tick failed', enabled: isAddonReleasePollEnabled },
  { key: 'website-faq', everyMs: WEBSITE_FAQ_TICK_MS, run: refreshWebsiteFaqCache, failed: 'website FAQ refresh failed', bootFailed: 'website FAQ boot refresh failed' },
  // Interval only, no boot run.
  { key: 'ticket-autoclose', everyMs: TICKET_AUTOCLOSE_TICK_MS, run: tickTicketAutoClose, failed: 'ticket autoclose tick failed' },
  { key: 'server-health', everyMs: SERVER_HEALTH_TICK_MS, run: async () => { await runServerHealthTick(); }, failed: 'Server health card tick failed' },
  { key: 'welcome-counter', everyMs: WELCOME_COUNTER_TICK_MS, run: async () => { await runWelcomeCounterTick(); }, failed: 'Welcome counter tick failed' },
  { key: 'self-check', everyMs: SELF_CHECK_TICK_MS, run: () => runDailySelfCheckTick(), failed: 'daily self-check failed' },
];

let timers: NodeJS.Timeout[] = [];
const ticks = createTickRunner(logger);
const runTick = ticks.run;

export function startScheduler(): void {
  if (timers.length > 0) {
    logger.warn('scheduler already running');
    return;
  }
  const enabled = TICKS.filter((tick) => tick.enabled?.() ?? true);
  for (const { key, run, everyMs, failed } of enabled) {
    if (everyMs !== undefined) timers.push(setInterval(() => runTick(key, run, failed ?? `${key} tick failed`), everyMs));
  }
  setImmediate(() => {
    for (const { key, run, bootFailed } of enabled) if (bootFailed) runTick(key, run, bootFailed);
  });

  logger.info(
    {
      reminderMs: REMINDER_TICK_MS,
      raidReminderMs: RAID_REMINDER_TICK_MS,
      announceMs: ANNOUNCE_TICK_MS,
      topicsMs: TOPICS_TICK_MS,
      countdownMs: COUNTDOWN_TICK_MS,
      rssMs: RSS_TICK_MS,
      giveawayMs: GIVEAWAY_TICK_MS,
      birthdayMs: BIRTHDAY_TICK_MS,
      ticketAutoCloseMs: TICKET_AUTOCLOSE_TICK_MS,
      blueTrackerMs: config.WOW_BLUE_TRACKER_URL ? BLUE_TRACKER_TICK_MS : 'disabled',
      addonReleasePollMs: isAddonReleasePollEnabled() ? config.ADDON_RELEASE_POLL_MINUTES * 60_000 : 'disabled',
      weeklyDigestMs: config.WEEKLY_DIGEST_ENABLED ? WEEKLY_DIGEST_TICK_MS : 'disabled',
      movieNightMs: MOVIE_NIGHT_TICK_MS,
      downloadLiveMs: DOWNLOAD_LIVE_TICK_MS,
      automaticBackupMs: config.AUTOMATIC_BACKUP_ENABLED ? AUTOMATIC_BACKUP_TICK_MS : 'disabled',
      webhookRetryMs: config.WEBHOOK_RETRY_ENABLED ? WEBHOOK_RETRY_TICK_MS : 'disabled',
      plexActivityCleanupMs: config.PLEX_ACTIVITY_RETENTION_DAYS > 0 ? PLEX_ACTIVITY_CLEANUP_TICK_MS : 'disabled',
      plexPauseFlushMs: PLEX_PAUSE_FLUSH_TICK_MS,
      plexCardMs: PLEX_CARD_TICK_MS,
      plexWeeklyMs: config.PLEX_WEEKLY_ENABLED ? PLEX_WEEKLY_TICK_MS : 'disabled',
      plexNewDigestMs: config.PLEX_NEW_DIGEST_ENABLED ? PLEX_NEW_DIGEST_TICK_MS : 'disabled',
      faqTopMs: config.FAQ_TOP_ENABLED ? FAQ_TOP_TICK_MS : 'disabled',
      unseenReportMs: config.PLEX_UNSEEN_REPORT_ENABLED ? UNSEEN_REPORT_TICK_MS : 'disabled',
      welcomeCounterMs: config.WELCOME_COUNTER_ENABLED ? WELCOME_COUNTER_TICK_MS : 'disabled',
      serverHealthMs: config.SERVER_HEALTH_CARD_ENABLED ? SERVER_HEALTH_TICK_MS : 'disabled',
      plexWeeklyNext: config.PLEX_WEEKLY_ENABLED ? plexWeeklyNextRun()?.toISOString() : 'disabled',
      plexStaleSessionMs: config.PLEX_STALE_SESSION_MINUTES > 0 ? PLEX_STALE_SESSION_TICK_MS : 'disabled',
    },
    'scheduler started',
  );
}

/** Waits for ticks that are mid-flight (e.g. posted to Discord, not yet stored) so a restart does not post them again. */
export function drainScheduler(): Promise<void> {
  return ticks.drain();
}

export function stopScheduler(): void {
  for (const timer of timers) clearInterval(timer);
  timers = [];
}

const COLOR_MAP: Record<string, number> = {
  brand: Colors.brand,
  info: Colors.info,
  success: Colors.success,
  warn: Colors.warn,
  danger: Colors.danger,
};

export async function processDueAnnouncements(): Promise<void> {
  const now = new Date();
  const due = db
    .select()
    .from(scheduledAnnouncements)
    .where(and(eq(scheduledAnnouncements.fired, false), lte(scheduledAnnouncements.fireAt, now)))
    .all();
  if (due.length === 0) return;

  const client = getClient();
  for (const a of due) {
    try {
      const channel = (await client.channels.fetch(a.channelId).catch(() => null)) as TextChannel | null;
      if (!channel?.isSendable()) {
        throw new Error(`scheduled announcement channel ${a.channelId} is unavailable`);
      }
      const recurringFooter = a.recurrence !== 'none' ? `Scheduled · wiederholt ${a.recurrence}` : 'Scheduled announcement';
      const embed = new EmbedBuilder()
        .setColor(COLOR_MAP[a.color] ?? Colors.brand)
        .setTitle(truncate(a.title, 256))
        .setDescription(truncate(a.message, 4000))
        .setFooter({ text: recurringFooter })
        .setTimestamp(new Date());
      await channel.send({ embeds: [embed] });

      if (a.recurrence === 'none') {
        db.update(scheduledAnnouncements)
          .set({ fired: true, lastFiredAt: now })
          .where(eq(scheduledAnnouncements.id, a.id))
          .run();
      } else {
        const recurrenceDay = a.recurrenceDay ?? a.fireAt.getDate();
        const next = nextRecurringFireAt(a.fireAt, a.recurrence, now, recurrenceDay);
        db.update(scheduledAnnouncements)
          .set({ fireAt: next, lastFiredAt: now, fired: false, recurrenceDay })
          .where(eq(scheduledAnnouncements.id, a.id))
          .run();
      }
      logger.info({ announceId: a.id, recurrence: a.recurrence }, 'scheduled announcement fired');
    } catch (err) {
      logger.error({ err, announceId: a.id }, 'announce delivery failed');
    }
  }
}

async function processDueReminders(): Promise<void> {
  const now = new Date();
  const due = db.select().from(reminders).where(lte(reminders.dueAt, now)).all();
  if (due.length === 0) return;

  const client = getClient();

  for (const r of due) {
    let delivered = false;
    try {
      const user = await client.users.fetch(r.userId);
      const embed = new EmbedBuilder()
        .setColor(Colors.info)
        .setTitle('⏰ Reminder')
        .setDescription(truncate(r.message, 3000))
        .setFooter({ text: `gesetzt am ${r.createdAt.toLocaleString('de-DE')}` })
        .setTimestamp(new Date());

      try {
        await user.send({ embeds: [embed] });
        delivered = true;
      } catch {
        if (r.guildId && r.channelId) {
          const guild = await client.guilds.fetch(config.DISCORD_GUILD_ID).catch(() => null);
          if (guild) {
            const channel = await guild.channels.fetch(r.channelId).catch(() => null);
            if (channel && channel.isSendable()) {
              await (channel as TextChannel).send({
                content: user.toString(),
                embeds: [embed],
                allowedMentions: { users: [r.userId] },
              });
              delivered = true;
            }
          }
        }
      }

      if (!delivered) logger.warn({ reminderId: r.id, attempts: r.attempts }, 'could not deliver reminder');
    } catch (err) {
      logger.error({ err, reminderId: r.id }, 'reminder delivery error');
    }

    if (delivered) {
      db.delete(reminders).where(eq(reminders.id, r.id)).run();
      continue;
    }

    const retryAt = nextReminderRetryAt(r.attempts, now);
    if (!retryAt) {
      db.delete(reminders).where(eq(reminders.id, r.id)).run();
      logger.error({ reminderId: r.id, attempts: r.attempts + 1 }, 'reminder abandoned after repeated delivery failures');
      continue;
    }
    db.update(reminders)
      .set({ attempts: r.attempts + 1, dueAt: retryAt })
      .where(eq(reminders.id, r.id))
      .run();
  }
}
