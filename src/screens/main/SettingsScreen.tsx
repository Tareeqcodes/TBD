import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { useAppStore, type Language, type ThemePreference } from '../../store/useAppStore';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../../constants/languages';
import { syncDailyReminder, notificationsSupported } from '../../services/notifications';

// Daily-reminder presets (value = "HH:mm", null = off).
const REMINDER_OPTIONS: { label: string; value: string | null }[] = [
  { label: 'Off', value: null },
  { label: 'Morning', value: '08:00' },
  { label: 'Midday', value: '12:30' },
  { label: 'Evening', value: '18:00' },
  { label: 'Night', value: '20:30' },
];

// Screen 9. Track framing, countdown duration (2–5s), notifications.
// Appearance options for the theme segmented control.
const THEME_OPTIONS: { label: string; value: ThemePreference }[] = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

export function SettingsScreen() {
  const styles = useThemedStyles(makeStyles);
  const track = useAppStore((s) => s.track);
  const setTrack = useAppStore((s) => s.setTrack);
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const setCountdownSeconds = useAppStore((s) => s.setCountdownSeconds);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const toggleTts = useAppStore((s) => s.toggleTts);
  const dailyReminderTime = useAppStore((s) => s.dailyReminderTime);
  const setDailyReminderTime = useAppStore((s) => s.setDailyReminderTime);
  const languages = useAppStore((s) => s.languages);
  const setLanguages = useAppStore((s) => s.setLanguages);
  const themePreference = useAppStore((s) => s.themePreference);
  const setThemePreference = useAppStore((s) => s.setThemePreference);
  const resetOnboarding = useAppStore((s) => s.resetOnboarding);

  const onPickReminder = (value: string | null) => {
    setDailyReminderTime(value);
    syncDailyReminder(value);
  };

  const toggleLanguage = (lng: Language) => {
    const next = languages.includes(lng)
      ? languages.filter((l) => l !== lng)
      : [...languages, lng];
    if (next.length === 0) return; // always keep at least one
    setLanguages(LANGUAGE_ORDER.filter((l) => next.includes(l)));
  };

  return (
    <Screen scroll>
      <AppText variant="title">Settings</AppText>

      <Section label="APPEARANCE">
        <View style={styles.segment}>
          {THEME_OPTIONS.map((opt) => {
            const active = themePreference === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => setThemePreference(opt.value)}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${opt.label} appearance`}
              >
                <AppText variant="label" color={active ? colors.onAccent : colors.textMuted}>
                  {opt.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section label="PRACTICE LANGUAGES">
        {LANGUAGE_ORDER.map((lng) => {
          const meta = LANGUAGE_META[lng];
          return (
            <Row key={lng} label={`${meta.flag}  ${meta.label}`}>
              <Switch
                value={languages.includes(lng)}
                onValueChange={() => toggleLanguage(lng)}
                accessibilityLabel={`Practise ${meta.label}`}
              />
            </Row>
          );
        })}
      </Section>

      <Section label="FRAMING">
        <Row label="Fluent but freeze">
          <Switch
            value={track === 'fluent'}
            onValueChange={() => setTrack('fluent')}
          />
        </Row>
        <Row label="Speaking anxiety">
          <Switch
            value={track === 'anxiety'}
            onValueChange={() => setTrack('anxiety')}
          />
        </Row>
      </Section>

      <Section label="COUNTDOWN">
        <View style={styles.segment}>
          {[2, 3, 4, 5].map((n) => {
            const active = countdownSeconds === n;
            return (
              <Pressable
                key={n}
                onPress={() => setCountdownSeconds(n)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${n} second countdown`}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
              >
                <AppText
                  variant="label"
                  color={active ? colors.onAccent : colors.textMuted}
                >
                  {n}s
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section label="PROMPTS">
        <Row label="Read prompts aloud (TTS)">
          <Switch
            value={ttsEnabled}
            onValueChange={toggleTts}
            accessibilityLabel="Read prompts aloud"
          />
        </Row>
      </Section>

      <Section label="DAILY REMINDER">
        <View style={styles.segment}>
          {REMINDER_OPTIONS.map((opt) => {
            const active = dailyReminderTime === opt.value;
            return (
              <Pressable
                key={opt.label}
                onPress={() => onPickReminder(opt.value)}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={
                  opt.value ? `Remind me in the ${opt.label.toLowerCase()}` : 'Reminders off'
                }
              >
                <AppText variant="label" color={active ? colors.onAccent : colors.textMuted}>
                  {opt.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="caption" color={colors.textFaint} style={styles.reminderHint}>
          {!notificationsSupported
            ? 'Reminders need a development build — they don’t fire in Expo Go.'
            : dailyReminderTime
              ? `We'll nudge you daily at ${dailyReminderTime}.`
              : 'A daily nudge is the easiest way to keep your streak alive.'}
        </AppText>
      </Section>

      <View style={styles.dev}>
        <AppText variant="caption" color={colors.textFaint}>
          DEV
        </AppText>
        <Button
          label="Reset onboarding"
          variant="secondary"
          onPress={resetOnboarding}
        />
      </View>
    </Screen>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.section}>
      <AppText variant="label" color={colors.textMuted} style={styles.sectionLabel}>
        {label}
      </AppText>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <AppText variant="body">{label}</AppText>
      {children}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  section: {
    marginTop: spacing.xl,
  },
  sectionLabel: {
    marginBottom: spacing.sm,
  },
  sectionBody: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    padding: spacing.xs,
    gap: spacing.xs,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.accent,
  },
  reminderHint: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  dev: {
    marginTop: spacing.xxl,
    gap: spacing.sm,
  },
});
