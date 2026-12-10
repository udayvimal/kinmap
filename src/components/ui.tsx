import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { initials } from '../lib/format';
import { colors, font, radius, shadow, space } from '../lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ---------------------------------------------------------------- Button
type ButtonProps = {
  title: string;
  onPress?: () => void | Promise<void>;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerOutline';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
};

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, style, compact }: ButtonProps) {
  const [busy, setBusy] = useState(false);
  const isLoading = loading || busy;
  const v = buttonVariants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || isLoading}
      onPress={async () => {
        if (!onPress) return;
        const r = onPress();
        if (r && typeof (r as Promise<void>).then === 'function') {
          setBusy(true);
          try {
            await r;
          } finally {
            setBusy(false);
          }
        }
      }}
      style={({ pressed }) => [
        styles.btn,
        compact && styles.btnCompact,
        { backgroundColor: v.bg, borderColor: v.border },
        (disabled || isLoading) && { opacity: 0.55 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
        style,
      ]}
    >
      {isLoading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.btnInner}>
          {icon && <Ionicons name={icon} size={compact ? 16 : 19} color={v.fg} style={{ marginRight: 8 }} />}
          <Text style={[styles.btnText, compact && { fontSize: 14 }, { color: v.fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const buttonVariants = {
  primary: { bg: colors.primary, fg: '#fff', border: colors.primary },
  secondary: { bg: colors.primarySoft, fg: colors.primary, border: colors.primarySoft },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.danger, fg: '#fff', border: colors.danger },
  dangerOutline: { bg: '#fff', fg: colors.danger, border: '#FECDD3' },
};

// ---------------------------------------------------------------- TextField
type FieldProps = TextInputProps & { label: string; icon?: IconName; error?: string | null; secure?: boolean };

export function TextField({ label, icon, error, secure, style, ...rest }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.field,
          focused && { borderColor: colors.primary, backgroundColor: '#fff' },
          !!error && { borderColor: colors.danger },
        ]}
      >
        {icon && <Ionicons name={icon} size={19} color={focused ? colors.primary : colors.textFaint} />}
        <TextInput
          placeholderTextColor={colors.textFaint}
          {...rest}
          secureTextEntry={hidden}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, style as StyleProp<TextStyle>]}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityLabel="Show or hide password">
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={19} color={colors.textFaint} />
          </Pressable>
        )}
      </View>
      {!!error && <Text style={styles.fieldError}>{error}</Text>}
    </View>
  );
}

// ---------------------------------------------------------------- Avatar
export function Avatar({
  name,
  color,
  size = 44,
  ring,
  statusColor,
}: {
  name: string;
  color: string;
  size?: number;
  ring?: string;
  statusColor?: string;
}) {
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: ring ? 2.5 : 0,
          borderColor: ring,
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{initials(name)}</Text>
      </View>
      {statusColor && (
        <View
          style={{
            position: 'absolute',
            right: -1,
            bottom: -1,
            width: size * 0.3,
            height: size * 0.3,
            borderRadius: size * 0.15,
            backgroundColor: statusColor,
            borderWidth: 2,
            borderColor: '#fff',
          }}
        />
      )}
    </View>
  );
}

// ---------------------------------------------------------------- Card & rows
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children.toUpperCase()}</Text>
      {right}
    </View>
  );
}

export function ListRow({
  icon,
  iconColor = colors.primary,
  title,
  subtitle,
  right,
  onPress,
  danger,
  last,
}: {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { backgroundColor: '#F8FAFC' }]}
    >
      {icon && (
        <View style={[styles.rowIcon, { backgroundColor: (danger ? colors.danger : iconColor) + '18' }]}>
          <Ionicons name={icon} size={19} color={danger ? colors.danger : iconColor} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[font.bodyStrong, danger && { color: colors.danger }]}>{title}</Text>
        {!!subtitle && <Text style={[font.small, { marginTop: 2 }]}>{subtitle}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null)}
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      {icon && <Ionicons name={icon} size={14} color={active ? '#fff' : colors.textMuted} style={{ marginRight: 5 }} />}
      <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Banner({
  tone,
  icon,
  text,
  action,
  onPress,
}: {
  tone: 'danger' | 'warning' | 'info';
  icon: IconName;
  text: string;
  action?: string;
  onPress?: () => void;
}) {
  const t = {
    danger: { bg: colors.danger, fg: '#fff' },
    warning: { bg: colors.warningSoft, fg: '#92400E' },
    info: { bg: colors.primarySoft, fg: colors.primaryDark },
  }[tone];
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.banner, { backgroundColor: t.bg }]}>
      <Ionicons name={icon} size={18} color={t.fg} />
      <Text style={[styles.bannerText, { color: t.fg }]} numberOfLines={2}>
        {text}
      </Text>
      {action && <Text style={[styles.bannerAction, { color: t.fg }]}>{action}</Text>}
    </Pressable>
  );
}

export function EmptyState({ icon, title, body, children }: { icon: IconName; title: string; body: string; children?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={34} color={colors.primary} />
      </View>
      <Text style={[font.h3, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[font.small, { textAlign: 'center', marginTop: 6, lineHeight: 19 }]}>{body}</Text>
      {children && <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>{children}</View>}
    </View>
  );
}

export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={font.h1}>{title}</Text>
        {!!subtitle && <Text style={[font.small, { marginTop: 2 }]}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    borderWidth: 1.5,
  },
  btnCompact: { height: 40, paddingHorizontal: space.lg, borderRadius: radius.sm + 2 },
  btnInner: { flexDirection: 'row', alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  label: { ...font.small, fontWeight: '600', color: colors.text, marginBottom: 6 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: space.md + 2,
  },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 0 },
  fieldError: { color: colors.danger, fontSize: 12.5, marginTop: 5 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, ...shadow.card },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xl,
    marginBottom: space.sm,
    paddingHorizontal: 4,
  },
  sectionTitle: { ...font.tiny },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13.5, fontWeight: '600', color: colors.text },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  bannerText: { flex: 1, fontSize: 14, fontWeight: '600' },
  bannerAction: { fontSize: 14, fontWeight: '800' },
  empty: { alignItems: 'center', padding: space.xxl },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.md },
});
