import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Icon } from '../../components';
import { colors, fonts, radius, spacing, useThemedStyles } from '../../theme';
import { entitled } from '../../config/features';
import {
  LANGUAGE_META,
  LANGUAGE_ORDER,
  ACCENTS,
  accentLabel,
  CEFR_LEVELS,
  LEVEL_LABEL,
  type Level,
} from '../../constants/languages';
import { useAppStore, type Language } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

// 13c — the active language's detail: stats, editable accent + level, switch to
// another owned language, and (Pro) add a new one.
function formatSpoken(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min >= 60) return `${Math.round(min / 60)}h`;
  return `${min}m`;
}

let styles: ReturnType<typeof makeStyles>;

export function LanguageDetailScreen() {
  styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const languages = useAppStore((s) => s.languages);
  const lp = useAppStore((s) => s.byLang[s.activeLanguage]);
  const streak = useAppStore((s) => s.streak);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const setAccent = useAppStore((s) => s.setAccent);
  const setLevel = useAppStore((s) => s.setLevel);

  const [picker, setPicker] = useState<null | 'accent' | 'level'>(null);

  const meta = LANGUAGE_META[activeLanguage];
  const others = LANGUAGE_ORDER.filter((l) => languages.includes(l) && l !== activeLanguage);
  const canAddMore = LANGUAGE_ORDER.some((l) => !languages.includes(l));

  return (
    <Screen scroll>
      {/* Back */}
      <Pressable onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to Settings">
        <Icon name="chevron-left" size={18} color={colors.text} />
        <AppText variant="label" color={colors.textMuted}>Settings</AppText>
      </Pressable>

      <AppText variant="overline" color={colors.textFaint} style={styles.overline}>
        LANGUAGE
      </AppText>

      {/* Hero: big code + name + accent·level */}
      <View style={styles.hero}>
        <View style={styles.flex1}>
          <AppText style={styles.code}>{meta.short}</AppText>
          <View style={styles.activeRow}>
            <View style={styles.dot} />
            <AppText style={styles.activeMeta}>ACTIVE · {accentLabel(activeLanguage, lp.accent)}</AppText>
          </View>
        </View>
        <View style={styles.heroRight}>
          <AppText style={styles.name}>{meta.label}</AppText>
          <AppText style={styles.sub}>
            {accentLabel(activeLanguage, lp.accent)}
            {lp.level ? ` · ${lp.level} ${LEVEL_LABEL[lp.level]}` : ''}
          </AppText>
        </View>
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        <Stat value={String(streak.current)} label="DAY STREAK" />
        <Stat value={String(lp.repLog.length)} label="CUES DONE" bordered />
        <Stat value={formatSpoken(lp.spokenMs)} label="SPOKEN" bordered />
      </View>

      {/* Accent & Level */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        ACCENT & LEVEL
      </AppText>
      <SettingRow label="Accent" value={accentLabel(activeLanguage, lp.accent)} onPress={() => setPicker('accent')} />
      <SettingRow
        label="Level"
        value={lp.level ? `${lp.level} · ${LEVEL_LABEL[lp.level]}` : 'Set your level'}
        onPress={() => setPicker('level')}
      />

      {/* Switch to another owned language */}
      {others.length > 0 ? (
        <>
          <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
            SWITCH TO
          </AppText>
          {others.map((l) => (
            <Pressable
              key={l}
              onPress={() => navigation.navigate('SwitchingHandoff', { to: l })}
              style={({ pressed }) => [styles.switchRow, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${LANGUAGE_META[l].label}`}
            >
              <AppText style={styles.switchCode}>{LANGUAGE_META[l].short}</AppText>
              <AppText variant="heading" style={styles.flex1}>{LANGUAGE_META[l].label}</AppText>
              <Icon name="chevron-right" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
        </>
      ) : null}

      {/* Add a second tongue (Pro) */}
      {canAddMore ? (
        <Pressable
          onPress={() => navigation.navigate('AddLanguage')}
          style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Add a second language with Pro"
        >
          <View style={styles.addPlus}>
            <AppText style={styles.addPlusText}>+</AppText>
          </View>
          <View style={styles.flex1}>
            <AppText style={styles.addTitle}>Add a second tongue</AppText>
            <View style={styles.addMetaRow}>
              {!entitled(isSubscribed, 'extra_languages') ? (
                <View style={styles.proPill}>
                  <AppText style={styles.proText}>PRO</AppText>
                </View>
              ) : null}
              <AppText style={styles.addMeta}>progress &amp; phrasebook stay separate</AppText>
            </View>
          </View>
          <Icon name="chevron-right" size={16} color={colors.textFaint} />
        </Pressable>
      ) : null}

      {/* Accent / Level pickers */}
      <PickerSheet
        visible={picker === 'accent'}
        title="Accent"
        onClose={() => setPicker(null)}
        options={ACCENTS[activeLanguage].map((a) => ({ key: a.id, label: a.label, selected: a.id === lp.accent }))}
        onPick={(id) => {
          setAccent(activeLanguage, id);
          setPicker(null);
        }}
      />
      <PickerSheet
        visible={picker === 'level'}
        title="Level"
        onClose={() => setPicker(null)}
        options={CEFR_LEVELS.map((lv) => ({ key: lv, label: `${lv} · ${LEVEL_LABEL[lv]}`, selected: lv === lp.level }))}
        onPick={(lv) => {
          setLevel(activeLanguage, lv as Level);
          setPicker(null);
        }}
      />
    </Screen>
  );
}

function Stat({ value, label, bordered }: { value: string; label: string; bordered?: boolean }) {
  return (
    <View style={[styles.stat, bordered && styles.statBordered]}>
      <AppText style={styles.statValue}>{value}</AppText>
      <AppText style={styles.statLabel}>{label}</AppText>
    </View>
  );
}

function SettingRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.settingRow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="heading" style={styles.flex1}>{label}</AppText>
      <AppText style={styles.settingValue}>{value}</AppText>
      <Icon name="chevron-right" size={15} color={colors.textFaint} />
    </Pressable>
  );
}

function PickerSheet({
  visible,
  title,
  options,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { key: string; label: string; selected: boolean }[];
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <AppText variant="heading" style={styles.sheetTitle}>{title}</AppText>
          {options.map((o) => (
            <Pressable
              key={o.key}
              onPress={() => onPick(o.key)}
              style={({ pressed }) => [styles.sheetRow, o.selected && styles.sheetRowActive, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ selected: o.selected }}
            >
              <AppText variant="label" color={o.selected ? colors.onLime : colors.text} style={styles.flex1}>
                {o.label}
              </AppText>
              {o.selected ? <Icon name="check" size={15} color={colors.onLime} /> : null}
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    back: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: spacing.xs },
    overline: { marginTop: spacing.lg, letterSpacing: 2 },
    flex1: { flex: 1, minWidth: 0 },
    hero: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.md },
    code: { fontFamily: fonts.extrabold, fontSize: 88, lineHeight: 84, letterSpacing: -5, color: colors.text },
    activeRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: spacing.sm },
    dot: { width: 7, height: 7, borderRadius: radius.pill, backgroundColor: colors.lime },
    activeMeta: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.6, color: colors.text },
    heroRight: { alignItems: 'flex-end', paddingTop: spacing.sm, maxWidth: '55%' },
    name: { fontFamily: fonts.bold, fontSize: 30, letterSpacing: -1.2, color: colors.text, textAlign: 'right' },
    sub: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textMuted, marginTop: 4, textAlign: 'right' },

    stats: {
      flexDirection: 'row',
      marginTop: spacing.xl,
      paddingTop: spacing.lg,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    stat: { flex: 1, paddingHorizontal: spacing.sm },
    statBordered: { borderLeftWidth: 1, borderLeftColor: colors.border },
    statValue: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.8, color: colors.text },
    statLabel: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.4, color: colors.textFaint, marginTop: 5 },

    sectionLabel: { marginTop: spacing.xl, marginBottom: spacing.xs, letterSpacing: 2 },
    settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md - 2 },
    settingValue: { fontFamily: fonts.medium, fontSize: 14, color: colors.textMuted },

    switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 3 },
    switchCode: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.8, color: colors.text, width: 40 },

    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      marginTop: spacing.xl,
      padding: spacing.md,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderStyle: 'dashed',
      borderRadius: radius.lg,
    },
    addPlus: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPlusText: { fontFamily: fonts.extrabold, fontSize: 18, color: colors.textFaint },
    addTitle: { fontFamily: fonts.bold, fontSize: 14.5, letterSpacing: -0.2, color: colors.text },
    addMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
    addMeta: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textMuted },
    // Fixed ink (not colors.accent, which flips to cream in dark) so the lime
    // "PRO" always reads.
    proPill: { backgroundColor: '#171512', borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3 },
    proText: { fontFamily: fonts.mono, fontSize: 9.5, letterSpacing: 1.4, color: colors.lime },

    // Picker sheet
    sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(23,21,18,0.35)' },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 2.5,
      borderColor: colors.borderStrong,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xl,
    },
    sheetHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: spacing.md },
    sheetTitle: { fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.4, marginBottom: spacing.sm },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md - 2,
      paddingHorizontal: spacing.md,
      borderRadius: radius.lg,
      marginTop: spacing.xs,
      backgroundColor: colors.surface,
    },
    sheetRowActive: { backgroundColor: colors.lime },
    pressed: { opacity: 0.6 },
  });
