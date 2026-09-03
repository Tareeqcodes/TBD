import React, { useState } from 'react';
import {
  Alert,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  UIManager,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, SegmentedControl, Icon, useToast, type IconName } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import Constants from 'expo-constants';
import { useAppStore, type Language, type ThemePreference } from '../../store/useAppStore';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../../constants/languages';
import { APP_NAME, PRIVACY_URL, TERMS_URL } from '../../constants/brand';
import { entitled } from '../../config/features';
import { syncDailyReminder } from '../../services/notifications';
import { restore } from '../../services/purchases';
import { deleteCloudData } from '../../services/progress';
import { clearAllRecordings } from '../../services/audioRetention';
import { resetSession } from '../../services/session';
import type { RootStackParamList } from '../../navigation/types';

// Enable smooth expand/collapse (the nested TTS row) on Android too.
if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Appearance options for the theme segmented control.
const THEME_OPTIONS: { label: string; value: ThemePreference }[] = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

const DEFAULT_REMINDER = '08:00';

const pad = (n: number) => n.toString().padStart(2, '0');

// "HH:mm" (24h) → a friendly 12h split for display.
function display12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h < 12 ? 'AM' : 'PM';
  return { hour12: h % 12 || 12, minute: pad(m), ampm };
}

// Shift a "HH:mm" time by a signed number of minutes, wrapping within the day.
function shiftTime(hhmm: string, deltaMinutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m + deltaMinutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function SettingsScreen() {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const hasPremiumVoice = entitled(isSubscribed, 'premium_voice');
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
  const handsFreeModeEnabled = useAppStore((s) => s.handsFreeModeEnabled);
  const setHandsFreeMode = useAppStore((s) => s.setHandsFreeMode);
  const userId = useAppStore((s) => s.userId);
  const resetOnboarding = useAppStore((s) => s.resetOnboarding);
  const deleteAllData = useAppStore((s) => s.deleteAllData);
  const setUserId = useAppStore((s) => s.setUserId);
  const showToast = useToast();
  const [busy, setBusy] = useState(false);

  // The working time; remembered locally so toggling the reminder off and back
  // on restores the last-picked time instead of resetting to the default.
  // Ink on-state for all toggles, replacing the iOS system green.
  const switchTrack = { false: colors.surfaceAlt, true: colors.accent };

  const [draft, setDraft] = useState(dailyReminderTime ?? DEFAULT_REMINDER);
  const reminderOn = dailyReminderTime != null;
  const { hour12, minute, ampm } = display12(draft);

  const applyReminder = (value: string | null) => {
    setDailyReminderTime(value);
    syncDailyReminder(value);
  };

  const toggleReminder = (on: boolean) => applyReminder(on ? draft : null);

  const adjustTime = (deltaMinutes: number) => {
    const next = shiftTime(draft, deltaMinutes);
    setDraft(next);
    if (reminderOn) applyReminder(next);
  };

  const onToggleHandsFree = (value: boolean) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setHandsFreeMode(value);
  };

  const toggleLanguage = (lng: Language) => {
    const next = languages.includes(lng)
      ? languages.filter((l) => l !== lng)
      : [...languages, lng];
    if (next.length === 0) return; // always keep at least one
    setLanguages(LANGUAGE_ORDER.filter((l) => next.includes(l)));
  };

  const onRestore = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await restore();
    setBusy(false);
    showToast(ok ? 'Purchases restored.' : 'No active subscription found.');
  };

  const onReplayIntro = () => {
    Alert.alert(
      'Replay the intro?',
      'Shows the welcome walkthrough again. Your progress is kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Replay', onPress: () => resetOnboarding() },
      ]
    );
  };

  const onDeleteData = () => {
    Alert.alert(
      'Delete my data?',
      "This permanently deletes your streak, recordings, and phrasebook — on this device and our servers. Your subscription is managed by Google Play and isn't affected. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (busy) return;
            setBusy(true);
            const uid = userId;
            if (uid) await deleteCloudData(uid);
            await clearAllRecordings();
            const newId = await resetSession();
            deleteAllData(); // wipes local + returns the app to onboarding
            setUserId(newId);
          },
        },
      ]
    );
  };

  return (
    <Screen scroll>
      <AppText variant="largeTitle">Settings</AppText>

      <Section label="APPEARANCE" icon="moon">
        <SegmentedControl
          bare
          options={THEME_OPTIONS}
          value={themePreference}
          onChange={setThemePreference}
          getA11yLabel={(o) => `${o.label} appearance`}
        />
      </Section>

      <Section label="PRACTICE LANGUAGES" icon="globe">
        {LANGUAGE_ORDER.map((lng) => {
          const meta = LANGUAGE_META[lng];
          return (
            <Row key={lng} label={`${meta.flag}  ${meta.label}`}>
              <Switch
                value={languages.includes(lng)}
                onValueChange={() => toggleLanguage(lng)}
                trackColor={switchTrack}
                accessibilityLabel={`Practise ${meta.label}`}
              />
            </Row>
          );
        })}
      </Section>

      <Section label="COUNTDOWN" icon="clock">
        <SegmentedControl
          bare
          options={[2, 3, 4, 5].map((n) => ({ label: `${n}s`, value: n }))}
          value={countdownSeconds}
          onChange={setCountdownSeconds}
          getA11yLabel={(o) => `${o.value} second countdown`}
        />
      </Section>

      {/* Hands-Free — a feature card that feels rewarding to switch on. */}
      <View style={[styles.featureCard, handsFreeModeEnabled && styles.featureCardOn]}>
        <View style={styles.featureRow}>
          <View style={[styles.iconTile, handsFreeModeEnabled && styles.iconTileOn]}>
            <Icon name="headphones" size={20} color={colors.accent} />
          </View>
          <View style={styles.featureText}>
            <View style={styles.titleRow}>
              <AppText variant="heading">Hands-Free Mode</AppText>
              {/* {handsFreeModeEnabled ? (
                <View style={styles.onBadge}>
                  <AppText variant="overline" color={colors.onAccent}>
                    ON
                  </AppText>
                </View>
              ) : null} */}
            </View>
            {/* <AppText variant="caption" color={colors.textMuted} style={styles.featureSub}>
              Practice with your phone in your pocket
            </AppText> */}
          </View>
          <Switch
            value={handsFreeModeEnabled}
            onValueChange={onToggleHandsFree}
            trackColor={switchTrack}
            accessibilityLabel="Hands-free mode"
          />
        </View>

        {!handsFreeModeEnabled ? (
          <View style={styles.subRow}>
            <View style={styles.featureText}>
              <AppText variant="label">Read cues aloud</AppText>
              {/* <AppText variant="caption" color={colors.textFaint} style={styles.featureSub}>
                Hear each cue before you answer
              </AppText> */}
            </View>
            <Switch
              value={ttsEnabled}
              onValueChange={toggleTts}
              trackColor={switchTrack}
              accessibilityLabel="Read cues aloud"
            />
          </View>
        ) : null}

        {/* Natural-voice upsell — free plays the device voice; Pro is lifelike. */}
        {!hasPremiumVoice ? (
          <Pressable
            onPress={() => navigation.navigate('Paywall')}
            accessibilityRole="button"
            accessibilityLabel="Upgrade to Pro for a natural voice"
            style={({ pressed }) => [styles.voiceUpsell, pressed && styles.voiceUpsellPressed]}
          >
            <Icon name="lock" size={16} color={colors.textMuted} />
            <View style={styles.featureText}>
              <AppText variant="label">Natural voice with Pro</AppText>
              <AppText variant="caption" color={colors.textMuted} style={styles.featureSub}>
                Free plays your device voice. Pro speaks in a lifelike human voice.
              </AppText>
            </View>
            <Icon name="chevron-right" size={18} color={colors.textFaint} />
          </Pressable>
        ) : null}
      </View>

      {/* Daily Reminder — toggle + an inline time picker. */}
      <View style={styles.featureCard}>
        <View style={styles.featureRow}>
          <View style={styles.iconTile}>
            <Icon name="bell" size={20} color={colors.accent} />
          </View>
          <View style={styles.featureText}>
            <AppText variant="heading">Daily Reminder</AppText>
            <AppText variant="caption" color={colors.textMuted} style={styles.featureSub}>
              A daily nudge keeps your streak alive
            </AppText>
          </View>
          <Switch
            value={reminderOn}
            onValueChange={toggleReminder}
            trackColor={switchTrack}
            accessibilityLabel="Daily reminder"
          />
        </View>

        {reminderOn ? (
          <View style={styles.timeWrap}>
            <AppText variant="display" color={colors.accent} mono center>
              {hour12}:{minute} {ampm}
            </AppText>
            <View style={styles.adjustRow}>
              <TimeAdjust
                label="Hour"
                value={`${hour12}`}
                onMinus={() => adjustTime(-60)}
                onPlus={() => adjustTime(60)}
              />
              <TimeAdjust
                label="Min"
                value={minute}
                onMinus={() => adjustTime(-5)}
                onPlus={() => adjustTime(5)}
              />
            </View>
          </View>
        ) : null}
      </View>

      <Section label="ACCOUNT & DATA" icon="shield">
        <LinkRow icon="refresh-cw" label="Restore purchases" onPress={onRestore} disabled={busy} />
        
        <View style={styles.rowDivider} />
        <LinkRow icon="lock" label="Privacy Policy" onPress={() => Linking.openURL(PRIVACY_URL)} />
        <View style={styles.rowDivider} />
        <LinkRow icon="file-text" label="Terms of Service" onPress={() => Linking.openURL(TERMS_URL)} />
        <View style={styles.rowDivider} />
        <LinkRow icon="trash-2" label="Delete my data" onPress={onDeleteData} destructive />
      </Section>

      <AppText variant="caption" color={colors.textFaint} center style={styles.versionFooter}>
        {APP_NAME} · v{Constants.expoConfig?.version ?? '1.0.0'}
      </AppText>
    </Screen>
  );
}

function Section({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: IconName;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        {icon ? <Icon name={icon} size={13} color={colors.textMuted} /> : null}
        <AppText variant="overline" color={colors.textMuted}>
          {label}
        </AppText>
      </View>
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

// A tappable settings row: leading icon · label · trailing chevron. `destructive`
// tints it red (the only place red appears in Settings).
function LinkRow({
  icon,
  label,
  onPress,
  destructive,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const tint = destructive ? colors.record : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.rowDisabled]}
    >
      <View style={styles.linkLeft}>
        <Icon name={icon} size={18} color={tint} />
        <AppText variant="body" color={destructive ? colors.record : colors.text}>
          {label}
        </AppText>
      </View>
      <Icon name="chevron-right" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

// A labelled −/+ adjuster for one field of the reminder time.
function TimeAdjust({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.adjustCol}>
      <AppText variant="overline" color={colors.textMuted}>
        {label}
      </AppText>
      <View style={styles.adjustPill}>
        <StepButton icon="minus" label={`Decrease ${label.toLowerCase()}`} onPress={onMinus} />
        <AppText variant="title" mono center style={styles.adjustValue}>
          {value}
        </AppText>
        <StepButton icon="plus" label={`Increase ${label.toLowerCase()}`} onPress={onPlus} />
      </View>
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.stepBtn, pressed && styles.stepBtnPressed]}
    >
      <Icon name={icon} size={18} color={colors.accent} />
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  section: {
    marginTop: spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionBody: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    ...shadows.card,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  rowPressed: {
    opacity: 0.6,
  },
  rowDisabled: {
    opacity: 0.4,
  },
  linkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  featureCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.md,
    marginTop: spacing.xl,
    ...shadows.card,
  },
  featureCardOn: {
    backgroundColor: colors.accentSoft,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileOn: {
    backgroundColor: colors.surface,
  },
  featureText: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  onBadge: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  featureSub: {
    marginTop: 2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  voiceUpsell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  voiceUpsellPressed: {
    opacity: 0.6,
  },
  timeWrap: {
    marginTop: spacing.md,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    alignItems: 'center',
    gap: spacing.md,
  },
  adjustRow: {
    flexDirection: 'row',
    gap: spacing.xl,
  },
  adjustCol: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  adjustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: spacing.xs,
  },
  adjustValue: {
    minWidth: 40,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  stepBtnPressed: {
    opacity: 0.6,
  },
  versionFooter: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
});
