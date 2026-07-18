import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag, Stepper } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { demoScenario } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { useDrillSession, type RepMeta } from '../../hooks/useDrillSession';
import { SILENCE_DBFS } from '../../audio/config';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'FirstScenario'>;

function meterLevel(metering: number | undefined): number {
  if (typeof metering !== 'number') return 0;
  const floor = -60;
  return Math.max(0, Math.min(1, (metering - floor) / -floor));
}
function fmt(ms: number): string {
  return `0:${Math.floor(ms / 1000).toString().padStart(2, '0')}`;
}

let styles: ReturnType<typeof makeStyles>;

export function FirstScenarioScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const demo = demoScenario(activeLanguage);
  const [started, setStarted] = useState(false);

  const onDone = useCallback(
    (uri: string | null, meta: RepMeta) => {
      navigation.replace('Result', {
        audioUri: uri,
        reflexMs: meta.reflexMs,
        durationMs: meta.durationMs,
      });
    },
    [navigation]
  );

  return (
    <Screen>
      <Stepper step={4} total={7} style={styles.stepper} />
      <Tag label="YOUR FIRST SCENARIO" color={colors.text} />

      <View style={styles.card}>
        <AppText variant="caption" color={colors.accent} style={styles.cardLabel}>
          {demo.label}
        </AppText>
        <AppText variant="heading" style={styles.scenario}>
          {demo.prompt}
        </AppText>
      </View>

      {started ? (
        <Recorder
          countdownSeconds={countdownSeconds}
          maxSeconds={demo.maxSeconds}
          onDone={onDone}
          onBack={() => navigation.goBack()}
        />
      ) : (
        <View style={styles.stage}>
          <View style={styles.ring}>
            <AppText variant="display" color={colors.accent}>
              {countdownSeconds}
            </AppText>
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            {`Speak when the timer ends · up to ${demo.maxSeconds}s`}
          </AppText>
          <View style={styles.cta}>
            <Button label="Start speaking" icon="play" onPress={() => setStarted(true)} />
          </View>
        </View>
      )}
    </Screen>
  );
}

// Live recorder reusing the core drill loop, in the onboarding visual style.
function Recorder({
  countdownSeconds,
  maxSeconds,
  onDone,
  onBack,
}: {
  countdownSeconds: number;
  maxSeconds: number;
  onDone: (uri: string | null, meta: RepMeta) => void;
  onBack: () => void;
}) {
  const { phase, countdownValue, elapsedMs, metering, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds: maxSeconds,
    onComplete: onDone,
  });

  if (phase === 'denied') {
    return (
      <View style={styles.stage}>
        <AppText variant="heading" center>
          Microphone is off
        </AppText>
        <AppText variant="caption" color={colors.textMuted} center>
          Enable the mic in Settings to record your rep.
        </AppText>
        <View style={styles.cta}>
          <Button label="Open Settings" onPress={() => Linking.openSettings()} />
          <Button label="Go back" variant="ghost" onPress={onBack} />
        </View>
      </View>
    );
  }

  if (phase === 'requesting') {
    return (
      <View style={styles.stage}>
        <ActivityIndicator color={colors.accent} />
        <AppText variant="caption" color={colors.textMuted}>
          Getting the mic ready…
        </AppText>
      </View>
    );
  }

  const isRecording = phase === 'recording';
  return (
    <View style={styles.stage}>
      {phase === 'countdown' ? (
        <>
          <View style={styles.ring}>
            <AppText variant="display" color={colors.accent}>
              {countdownValue}
            </AppText>
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            Get ready  start speaking when the mic goes live.
          </AppText>
        </>
      ) : (
        <>
          <View style={styles.recRow}>
            <View style={styles.recDot} />
            <AppText variant="heading" color={colors.record}>
              Recording
            </AppText>
            <AppText variant="heading" color={colors.textMuted}>
              {fmt(elapsedMs)}
            </AppText>
          </View>
          <View style={styles.meterTrack}>
            <View
              style={[
                styles.meterFill,
                {
                  width: `${meterLevel(metering) * 100}%`,
                  backgroundColor:
                    (metering ?? -160) > SILENCE_DBFS ? colors.success : colors.textFaint,
                },
              ]}
            />
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            {`Auto-stops on silence · max ${maxSeconds}s`}
          </AppText>
        </>
      )}

      <View style={styles.cta}>
        <Button
          label={isRecording ? 'Done speaking' : 'Get ready…'}
          onPress={stop}
          disabled={!isRecording}
        />
      </View>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  stepper: {
    marginBottom: spacing.md,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
    borderRadius: radius.sm,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  cardLabel: {
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  scenario: {
    lineHeight: 25,
    fontWeight: '500',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  ring: {
    width: 92,
    height: 92,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cta: {
    alignSelf: 'stretch',
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  recDot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.record,
  },
  meterTrack: {
    alignSelf: 'stretch',
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
});
