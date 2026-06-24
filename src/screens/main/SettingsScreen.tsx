import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';

// Screen 9. Track framing, countdown duration (2–5s), notifications.
export function SettingsScreen() {
  const track = useAppStore((s) => s.track);
  const setTrack = useAppStore((s) => s.setTrack);
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const setCountdownSeconds = useAppStore((s) => s.setCountdownSeconds);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const toggleTts = useAppStore((s) => s.toggleTts);
  const resetOnboarding = useAppStore((s) => s.resetOnboarding);

  return (
    <Screen scroll>
      <AppText variant="title">Settings</AppText>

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
          <Switch value={ttsEnabled} onValueChange={toggleTts} />
        </Row>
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
  return (
    <View style={styles.row}>
      <AppText variant="body">{label}</AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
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
  dev: {
    marginTop: spacing.xxl,
    gap: spacing.sm,
  },
});
