import type { AndroidSymbol } from 'expo-symbols';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Icon({ name, size = 22, color }: { name: AndroidSymbol; size?: number; color?: string }) {
  const theme = useTheme();
  return <SymbolView name={{ android: name, web: name }} size={size} tintColor={color ?? theme.text} />;
}

/** Tab screen scaffold: safe area, large title, optional action, scrolling content. */
export function Screen({
  title,
  subtitle,
  action,
  children,
  scroll = true,
  tabScreen = true,
  refreshing,
  onRefresh,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  tabScreen?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const theme = useTheme();
  const header = title ? (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <ThemedText type="title">{title}</ThemedText>
        {subtitle ? <ThemedText type="caption">{subtitle}</ThemedText> : null}
      </View>
      {action}
    </View>
  ) : null;
  const bottom = tabScreen ? BottomTabInset + Spacing.four : Spacing.five;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={tabScreen ? ['top'] : []}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[theme.primary]} progressBackgroundColor={theme.backgroundElement} />
            ) : undefined
          }>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1, paddingBottom: 0 }]}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const theme = useTheme();
  const base = [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} android_ripple={{ color: theme.backgroundSelected }} style={base}>
      {children}
    </Pressable>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  loading,
  compact,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: AndroidSymbol;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary },
    secondary: { bg: theme.primarySoft, fg: theme.primary, border: theme.primarySoft },
    ghost: { bg: 'transparent', fg: theme.primary, border: theme.border },
    danger: { bg: theme.dangerSoft, fg: theme.danger, border: theme.dangerSoft },
  };
  const p = palette[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      android_ripple={{ color: theme.backgroundSelected }}
      style={[
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: p.bg, borderColor: p.border, opacity: disabled ? 0.5 : 1 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={p.fg} size="small" /> : icon ? <Icon name={icon} size={18} color={p.fg} /> : null}
      <ThemedText type="smallBold" style={{ color: p.fg }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color }: { icon: AndroidSymbol; onPress: () => void; label: string; color?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      android_ripple={{ color: theme.backgroundSelected, borderless: true }}
      style={styles.iconButton}>
      <Icon name={icon} color={color ?? theme.text} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: AndroidSymbol }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.primary : theme.backgroundElement,
          borderColor: selected ? theme.primary : theme.border,
        },
      ]}>
      {icon ? <Icon name={icon} size={16} color={selected ? theme.onPrimary : theme.textSecondary} /> : null}
      <ThemedText type="small" style={{ color: selected ? theme.onPrimary : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' }) {
  const theme = useTheme();
  const map: Record<string, [ThemeColor, ThemeColor]> = {
    neutral: ['backgroundSelected', 'textSecondary'],
    primary: ['primarySoft', 'primary'],
    success: ['successSoft', 'success'],
    warning: ['warningSoft', 'warning'],
    danger: ['dangerSoft', 'danger'],
  };
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.badge, { backgroundColor: theme[bg] }]}>
      <ThemedText type="caption" style={{ color: theme[fg] }}>
        {label}
      </ThemedText>
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <ThemedText type="subtitle" style={{ flex: 1 }}>
        {children}
      </ThemedText>
      {action}
    </View>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label?: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      {label ? <ThemedText type="caption">{label}</ThemedText> : null}
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...props}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
          props.multiline && { minHeight: 96, textAlignVertical: 'top' },
          props.style,
        ]}
      />
      {hint ? <ThemedText type="caption">{hint}</ThemedText> : null}
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: AndroidSymbol; title: string; body: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
        <Icon name={icon} size={32} color={theme.primary} />
      </View>
      <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
        {body}
      </ThemedText>
      {action}
    </View>
  );
}

const AVATAR_COLORS = ['#5B3DF5', '#E5484D', '#12A594', '#F76B15', '#3E63DD', '#D6409F', '#30A46C', '#8E4EC6'];

export function Avatar({ name, seed, size = 40 }: { name: string; seed?: string; size?: number }) {
  const key = seed ?? name;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  const bg = AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
  const initials = name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <ThemedText style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials || '?'}</ThemedText>
    </View>
  );
}

export function Row({ children, style, gap = Spacing.two }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two },
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two, overflow: 'hidden' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 12,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  buttonCompact: { paddingVertical: 8, paddingHorizontal: 12 },
  iconButton: { padding: Spacing.two, borderRadius: Radius.pill },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  badge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: Radius.pill, alignSelf: 'flex-start' },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.two },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five, paddingHorizontal: Spacing.three },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
});
