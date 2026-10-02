import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Icon, useToast } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { useAppStore, type ThemePreference } from '../../store/useAppStore';
import { LANGUAGE_META, accentLabel } from '../../constants/languages';
import { LEGAL_URL } from '../../constants/brand';
import { syncDailyReminder } from '../../services/notifications';
import { restore } from '../../services/purchases';
import { deleteCloudData } from '../../services/progress';
import { clearAllRecordings } from '../../services/audioRetention';
import { signOut } from '../../services/session';
import type { RootStackParamList } from '../../navigation/types';

// Destructive red — the one place a true red appears (delete).
const DANGER = '#C2432A';

const COUNTDOWN_CYCLE = [2, 3, 4, 5];
const THEME_CYCLE: ThemePreference[] = ['system', 'light', 'dark'];
const THEME_LABEL: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

const DEFAULT_REMINDER = '08:00';
const pad = (n: number) => n.toString().padStart(2, '0');

function display12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h < 12 ? 'AM' : 'PM';
  return { hour12: h % 12 || 12, minute: pad(m), ampm };
}
function shiftTime(hhmm: string, deltaMinutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m + deltaMinutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function SettingsScreen() {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const setCountdownSeconds = useAppStore((s) => s.setCountdownSeconds);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const toggleTts = useAppStore((s) => s.toggleTts);
  const dailyReminderTime = useAppStore((s) => s.dailyReminderTime);
  const setDailyReminderTime = useAppStore((s) => s.setDailyReminderTime);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const activeAccent = useAppStore((s) => s.byLang[s.activeLanguage].accent);
  const activeMeta = LANGUAGE_META[activeLanguage];
  const themePreference = useAppStore((s) => s.themePreference);
  const setThemePreference = useAppStore((s) => s.setThemePreference);
  const handsFreeModeEnabled = useAppStore((s) => s.handsFreeModeEnabled);
  const setHandsFreeMode = useAppStore((s) => s.setHandsFreeMode);
  const userId = useAppStore((s) => s.userId);
  const userName = useAppStore((s) => s.userName);
  const userEmail = useAppStore((s) => s.userEmail);
  const deleteAllData = useAppStore((s) => s.deleteAllData);
  const clearAuthUser = useAppStore((s) => s.clearAuthUser);
  const showToast = useToast();
  const [busy, setBusy] = useState(false);

  const displayName = userName?.trim() || 'Your account';
  const initial = (userName?.trim()?.[0] || userEmail?.trim()?.[0] || '?').toUpperCase();

  const [draft, setDraft] = useState(dailyReminderTime ?? DEFAULT_REMINDER);
  const reminderOn = dailyReminderTime != null;
  const { hour12, minute, ampm } = display12(draft);

  const applyReminder = (value: string | null) => {
    setDailyReminderTime(value);
    syncDailyReminder(value);
  };
  const toggleReminder = () => applyReminder(reminderOn ? null : draft);
  const adjustTime = (deltaMinutes: number) => {
    const next = shiftTime(draft, deltaMinutes);
    setDraft(next);
    if (reminderOn) applyReminder(next);
  };

  const cycleCountdown = () => {
    const i = COUNTDOWN_CYCLE.indexOf(countdownSeconds);
    setCountdownSeconds(COUNTDOWN_CYCLE[(i + 1) % COUNTDOWN_CYCLE.length]);
  };
  const cycleTheme = () => {
    const i = THEME_CYCLE.indexOf(themePreference);
    setThemePreference(THEME_CYCLE[(i + 1) % THEME_CYCLE.length]);
  };

  const onRestore = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await restore();
    setBusy(false);
    showToast(ok ? 'Purchases restored.' : 'No active subscription found.');
  };

  const onSignOut = () => {
    Alert.alert('Sign out?', 'Your progress stays safely backed up to your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        onPress: async () => {
          if (busy) return;
          setBusy(true);
          await signOut();
          // Drops to the Login gate (userId is now null). Local progress stays.
          clearAuthUser();
        },
      },
    ]);
  };

  const onDeleteData = () => {
    Alert.alert(
      'Delete my data?',
      "This permanently deletes your streak, recordings, and phrasebook on this device and our servers, and signs you out. Your subscription is managed by the app store and isn't affected. This can't be undone.",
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
            await signOut();
            // Wipe local state AND identity → back to the Login gate.
            deleteAllData();
          },
        },
      ]
    );
  };

  return (
    <Screen scroll>
      {/* Profile — flat row (no border/shadow) */}
      <View style={styles.profileRow}>
        <View style={styles.avatar}>
          <AppText style={styles.avatarText}>{initial}</AppText>
        </View>
        <View style={styles.flex1}>
          <AppText variant="heading" style={styles.profileName} numberOfLines={1}>
            {displayName}
          </AppText>
          {userEmail ? (
            <AppText variant="caption" color={colors.textFaint} style={styles.profileEmail} numberOfLines={1}>
              {userEmail}
            </AppText>
          ) : null}
        </View>
      </View>

      {/* Go Pro — compact ink pill, only when not subscribed */}
      {!isSubscribed ? (
        <Pressable
          onPress={() => navigation.navigate('Paywall')}
          accessibilityRole="button"
          accessibilityLabel="Go Pro — unlock everything"
          style={({ pressed }) => [styles.goProPill, pressed && styles.pressed]}
        >
          <Icon name="star" size={16} color={colors.lime} />
          <AppText variant="label" color={colors.onAccent} style={styles.goProLabel}>
            Go Pro
          </AppText>
          <AppText variant="caption" color={colors.textFaint}>
            Unlock everything
          </AppText>
        </Pressable>
      ) : null}

      {/* Practice */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        PRACTICE
      </AppText>

      {/* Setup as a sentence — tap the highlighted words */}
      <View style={styles.sentence}>
        {'You practice with a'.split(' ').map((w, i) => (
          <AppText key={`a${i}`} style={styles.word}>
            {w}
          </AppText>
        ))}
        <WordChip label={`${countdownSeconds}s`} onPress={cycleCountdown} styles={styles} />
        {'pause before you speak, and hands-free is'.split(' ').map((w, i) => (
          <AppText key={`b${i}`} style={styles.word}>
            {w}
          </AppText>
        ))}
        <View style={styles.tight}>
          <WordChip
            label={handsFreeModeEnabled ? 'on' : 'off'}
            onPress={() => setHandsFreeMode(!handsFreeModeEnabled)}
            styles={styles}
          />
          <AppText style={styles.word}>.</AppText>
        </View>
      </View>

      {/* Read cues aloud — only relevant with hands-free on */}
      {handsFreeModeEnabled ? (
        <Pressable onPress={toggleTts} style={styles.readRow} accessibilityRole="switch" accessibilityLabel="Read cues aloud" accessibilityState={{ checked: ttsEnabled }}>
          <View style={styles.flex1}>
            <AppText variant="label">Read cues aloud</AppText>
            <AppText variant="caption" color={colors.textFaint} style={styles.readSub}>
              Only matters with hands-free on
            </AppText>
          </View>
          <PillToggle on={ttsEnabled} styles={styles} />
        </Pressable>
      ) : null}

      {/* Language — single active-course row → detail (13b) */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        LANGUAGE
      </AppText>
      <Pressable
        onPress={() => navigation.navigate('LanguageDetail')}
        accessibilityRole="button"
        accessibilityLabel={`${activeMeta.label}, active. Manage languages`}
        style={({ pressed }) => [styles.langActiveRow, pressed && styles.pressed]}
      >
        <AppText style={styles.langCode}>{activeMeta.short}</AppText>
        <View style={styles.flex1}>
          <AppText variant="heading" style={styles.langName}>
            {activeMeta.label}
          </AppText>
          <View style={styles.langActiveMetaRow}>
            <View style={styles.langDot} />
            <AppText style={styles.langActiveMeta}>ACTIVE · {accentLabel(activeLanguage, activeAccent)}</AppText>
          </View>
        </View>
        <Icon name="chevron-right" size={17} color={colors.textFaint} />
      </Pressable>

      {/* Appearance (kept, in 3b's row style) */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        APPEARANCE
      </AppText>
      <View style={styles.settingRow}>
        <AppText variant="heading" style={styles.langName}>
          Theme
        </AppText>
        <WordChip label={THEME_LABEL[themePreference]} onPress={cycleTheme} styles={styles} small />
      </View>

      {/* Daily reminder (kept, in 3b's row style) */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        DAILY REMINDER
      </AppText>
      <Pressable
        onPress={toggleReminder}
        accessibilityRole="switch"
        accessibilityLabel="Daily nudge"
        accessibilityState={{ checked: reminderOn }}
        style={styles.settingRow}
      >
        <View style={styles.flex1}>
          <AppText variant="heading" style={styles.langName}>
            Daily nudge
          </AppText>
          <AppText variant="caption" color={colors.textFaint} style={styles.readSub}>
            Keeps your streak alive
          </AppText>
        </View>
        <PillToggle on={reminderOn} styles={styles} />
      </Pressable>
      {reminderOn ? (
        <View style={styles.timeWrap}>
          <AppText variant="title" mono>
            {hour12}:{minute} {ampm}
          </AppText>
          <View style={styles.adjustRow}>
            <TimeAdjust label="Hr" onMinus={() => adjustTime(-60)} onPlus={() => adjustTime(60)} styles={styles} />
            <TimeAdjust label="Min" onMinus={() => adjustTime(-5)} onPlus={() => adjustTime(5)} styles={styles} />
          </View>
        </View>
      ) : null}

      {/* Account */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        ACCOUNT
      </AppText>
      <AccountRow label="Restore purchases" onPress={onRestore} disabled={busy} styles={styles} />
      <AccountRow label="Privacy & terms" onPress={() => Linking.openURL(LEGAL_URL)} styles={styles} />
      <AccountRow label="Sign out" onPress={onSignOut} disabled={busy} styles={styles} />

      <Pressable onPress={onDeleteData} style={styles.deleteRow} accessibilityRole="button" accessibilityLabel="Delete my data">
        <Icon name="trash-2" size={16} color={DANGER} />
        <AppText variant="label" color={DANGER}>
          Delete my data
        </AppText>
      </Pressable>
    </Screen>
  );
}

// A highlighted, tappable word in the setup sentence (lime sticker chip).
function WordChip({
  label,
  onPress,
  styles,
  small,
}: {
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  small?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.chip, small && styles.chipSmall]}
    >
      <AppText style={small ? styles.chipTextSmall : styles.chipText}>{label}</AppText>
    </Pressable>
  );
}

// The custom pill switch (ink outline, ink knob; lime when on).
function PillToggle({ on, styles }: { on: boolean; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={[styles.toggle, on ? styles.toggleOn : styles.toggleOff]}>
      <View style={[styles.knob, { backgroundColor: on ? colors.onLime : colors.borderStrong }]} />
    </View>
  );
}

function TimeAdjust({
  label,
  onMinus,
  onPlus,
  styles,
}: {
  label: string;
  onMinus: () => void;
  onPlus: () => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.adjustCol}>
      <AppText variant="overline" color={colors.textFaint}>
        {label}
      </AppText>
      <View style={styles.adjustPill}>
        <Pressable onPress={onMinus} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Decrease ${label}`}>
          <Icon name="minus" size={16} color={colors.text} />
        </Pressable>
        <Pressable onPress={onPlus} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`Increase ${label}`}>
          <Icon name="plus" size={16} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

function AccountRow({
  label,
  onPress,
  disabled,
  styles,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.accountRow, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <AppText variant="heading" style={styles.langName}>
        {label}
      </AppText>
      <Icon name="chevron-right" size={17} color={colors.textFaint} />
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    avatar: {
      width: 52,
      height: 52,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.onLime },
    profileName: { fontSize: 18 },
    profileEmail: { marginTop: 1 },
    goProPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
      marginTop: spacing.sm,
    },
    goProLabel: { flex: 1 },

    sentence: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 6,
      rowGap: 8,
      marginTop: spacing.xs,
    },
    word: {
      fontSize: 25,
      lineHeight: 40,
      letterSpacing: -0.4,
      fontFamily: fonts.semibold,
      color: colors.text,
    },
    tight: { flexDirection: 'row', alignItems: 'center' },
    chip: {
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      borderRadius: 10,
      paddingHorizontal: 9,
      paddingVertical: 1,
      ...stickerShadow(colors.borderStrong, 3, 3),
    },
    chipSmall: { paddingVertical: 3 },
    chipText: { fontSize: 22, fontFamily: fonts.extrabold, color: colors.onLime },
    chipTextSmall: { fontSize: 15, fontFamily: fonts.extrabold, color: colors.onLime },

    readRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginTop: spacing.lg,
    },
    readSub: { marginTop: 1 },
    flex1: { flex: 1 },

    sectionLabel: { marginTop: spacing.xl, marginBottom: spacing.xs },

    langActiveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 3,
    },
    langCode: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.9, color: colors.text, width: 42 },
    langActiveMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
    langDot: { width: 5, height: 5, borderRadius: radius.pill, backgroundColor: colors.lime },
    langActiveMeta: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.4, color: colors.textMuted },
    langName: { flex: 1, fontSize: 16 },

    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 3,
    },

    // Custom pill switch
    toggle: {
      width: 50,
      height: 30,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      padding: 2,
      flexDirection: 'row',
      alignItems: 'center',
    },
    toggleOn: { backgroundColor: colors.lime, justifyContent: 'flex-end' },
    toggleOff: { backgroundColor: colors.surfaceAlt, justifyContent: 'flex-start' },
    knob: { width: 20, height: 20, borderRadius: radius.pill },

    timeWrap: {
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
    },
    adjustRow: { flexDirection: 'row', gap: spacing.lg },
    adjustCol: { alignItems: 'center', gap: spacing.xs },
    adjustPill: {
      flexDirection: 'row',
      gap: spacing.sm,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      padding: spacing.xs,
    },
    stepBtn: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },

    accountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      borderTopWidth: 2,
      borderTopColor: colors.border,
    },
    pressed: { opacity: 0.6 },
    disabled: { opacity: 0.4 },
    deleteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.lg,
      marginTop: spacing.sm,
    },
  });
