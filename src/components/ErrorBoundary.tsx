import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';
import { Button } from './Button';
import { Screen } from './Screen';

interface Props {
  children: React.ReactNode;
}
interface State {
  hasError: boolean;
}

/**
 * Top-level crash guard: catches any render error below it and shows a calm
 * recovery screen instead of a white screen of death. "Try again" clears the
 * error and re-renders the tree. Wrap the app root in this.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // The fallback UI is the user-facing recovery. Hook up crash reporting here
    // later if desired (kept side-effect-free for now).
  }

  reset = (): void => this.setState({ hasError: false });

  render(): React.ReactNode {
    if (this.state.hasError) return <ErrorFallback onReset={this.reset} />;
    return this.props.children;
  }
}

function ErrorFallback({ onReset }: { onReset: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen center>
      <View style={styles.body}>
        <AppText variant="display" center>
          😅
        </AppText>
        <AppText variant="title" center>
          Something went wrong
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          The app hit an unexpected snag. Your progress is saved — give it another go.
        </AppText>
      </View>
      <Button label="Try again" icon="rotate-ccw" onPress={onReset} style={styles.btn} />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { gap: spacing.md, alignItems: 'center' },
    sub: { marginTop: spacing.xs },
    btn: { marginTop: spacing.xl, alignSelf: 'stretch' },
  });
