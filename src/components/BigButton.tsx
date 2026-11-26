import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export type BigButtonVariant =
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'warning'
  | 'yape'
  | 'plin'
  | 'dark';

export interface BigButtonProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  variant?: BigButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const VARIANT_COLORS: Record<
  BigButtonVariant,
  { bg: string; pressed: string; text: string; border?: string }
> = {
  primary: { bg: '#0F7A43', pressed: '#0B5E33', text: '#FFFFFF' },
  secondary: {
    bg: '#FFFFFF',
    pressed: '#F1F5F9',
    text: '#0F172A',
    border: '#CBD5E1',
  },
  danger: { bg: '#C62828', pressed: '#991B1B', text: '#FFFFFF' },
  warning: { bg: '#D97706', pressed: '#B45309', text: '#FFFFFF' },
  yape: { bg: '#742384', pressed: '#5B1A68', text: '#FFFFFF' },
  plin: { bg: '#0097A7', pressed: '#007B88', text: '#FFFFFF' },
  dark: { bg: '#1E293B', pressed: '#0F172A', text: '#FFFFFF' },
};

export function BigButton({
  title,
  subtitle,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  compact = false,
  style,
}: BigButtonProps) {
  const palette = VARIANT_COLORS[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.regular,
        {
          backgroundColor: pressed && !isDisabled ? palette.pressed : palette.bg,
          borderColor: palette.border ?? 'transparent',
          borderWidth: palette.border ? 1.5 : 0,
        },
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.text} size="small" />
      ) : (
        <View style={styles.content}>
          <Text
            style={[
              styles.title,
              compact && styles.titleCompact,
              { color: palette.text },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[styles.subtitle, { color: palette.text }]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  regular: {
    minHeight: 54,
    paddingVertical: 12,
  },
  compact: {
    minHeight: 48,
    paddingVertical: 8,
  },
  disabled: {
    opacity: 0.45,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  titleCompact: {
    fontSize: 15,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    opacity: 0.9,
    marginTop: 2,
  },
});
